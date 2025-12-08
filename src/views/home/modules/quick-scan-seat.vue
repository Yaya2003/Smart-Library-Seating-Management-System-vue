<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from 'vue';
import dayjs from 'dayjs';
import type { IScannerControls } from '@zxing/browser';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { Modal, message } from 'ant-design-vue';
import { scanCheckin } from '@/service/api/reservation';
import { getSeatDetail } from '@/service/api/seat';
import { useAuthStore } from '@/store/modules/auth';

const authStore = useAuthStore();

const scanning = ref(false);
const modalVisible = ref(false);
const faceModalVisible = ref(false);
const videoRef = ref<HTMLVideoElement | null>(null);
const faceVideoRef = ref<HTMLVideoElement | null>(null);

let qrMediaStream: MediaStream | null = null;
let faceMediaStream: MediaStream | null = null;
let rafId: number | null = null;
let zxingReader: BrowserMultiFormatReader | null = null;
let zxingControls: IScannerControls | null = null;

const barcodeSupported = typeof (window as any).BarcodeDetector !== 'undefined';
const detector = barcodeSupported ? new (window as any).BarcodeDetector({ formats: ['qr_code'] }) : null;
const seatLabelCache = new Map<number, string>();

// 存储扫码获取的信息
const scanData = ref<{
  token: string;
  seatId: number;
  seatLabel: string;
  timeSlot: string;
  remainMinutes: number;
} | null>(null);

type FaceRecognitionWsResponse = {
  code: number;
  msg?: string;
  data?: number | null;
  score?: number | null;
};

function getFaceWsUrl() {
  const env = import.meta.env as Record<string, string | undefined>;
  if (env.VITE_FACE_WS_URL) return env.VITE_FACE_WS_URL;
  const origin = window.location.origin;
  const protocol = origin.startsWith('https') ? 'wss' : 'ws';
  return `${origin.replace(/^https?/, protocol)}/proxy-face-ws/recognize`;
}

function recognizeFace(imageBase64: string): Promise<FaceRecognitionWsResponse> {
  const url = getFaceWsUrl();
  if (!url) return Promise.reject(new Error('人脸识别 WebSocket 地址不可用'));

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let settled = false;

    const finalize = (payload: FaceRecognitionWsResponse | unknown, isError = false) => {
      if (settled) return;
      settled = true;
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      } catch {}
      if (isError) reject(payload);
      else resolve(payload as FaceRecognitionWsResponse);
    };

    ws.addEventListener('open', () => {
      ws.send(imageBase64);
    });
    ws.addEventListener('message', event => {
      try {
        const payload = JSON.parse(event.data) as FaceRecognitionWsResponse;
        finalize(payload);
      } catch (err) {
        finalize(err, true);
      }
    });
    ws.addEventListener('error', event => finalize(event, true));
  });
}

function extractToken(raw: string) {
  if (!raw) return { token: '', seatId: undefined as number | undefined };
  try {
    const url = new URL(raw);
    const seatId = url.searchParams.get('seatId') ? Number(url.searchParams.get('seatId')) : undefined;
    const token = url.searchParams.get('token') || raw;
    return { token, seatId };
  } catch {
    return { token: raw, seatId: undefined };
  }
}

function currentTimeSlot() {
  const now = dayjs();
  const today = now.startOf('day');
  const range = [
    { value: 'MORNING', start: today.add(8, 'hour'), end: today.add(12, 'hour') },
    {
      value: 'AFTERNOON',
      start: today.add(12, 'hour').add(30, 'minute'),
      end: today.add(17, 'hour').add(30, 'minute')
    },
    { value: 'EVENING', start: today.add(18, 'hour'), end: today.add(22, 'hour') }
  ];
  const slot = range.find(r => now.isAfter(r.start) && now.isBefore(r.end));
  return slot?.value;
}

function timeSlotLabel(slot?: string) {
  const map: Record<string, string> = {
    MORNING: '上午 08:00-12:00',
    AFTERNOON: '下午 12:30-17:30',
    EVENING: '晚上 18:00-22:00'
  };
  return slot ? map[slot] || slot : '';
}

async function getSeatLabel(seatId: number) {
  if (seatLabelCache.has(seatId)) {
    return seatLabelCache.get(seatId) as string;
  }
  try {
    const res = await getSeatDetail(seatId);
    const seat = res.data || {};
    const label =
      seat.name || (seat.rowNo != null && seat.colNo != null ? `${seat.rowNo}排第${seat.colNo}列` : `座位 ${seatId}`);
    seatLabelCache.set(seatId, label);
    return label;
  } catch {
    return `座位 ${seatId}`;
  }
}

function stopQrScan() {
  if (zxingControls) {
    zxingControls.stop();
    zxingControls = null;
  }
  if (zxingReader) {
    if (typeof zxingReader.reset === 'function') {
      zxingReader.reset();
    } else if (typeof (zxingReader as any).close === 'function') {
      (zxingReader as any).close();
    }
    zxingReader = null;
  }
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (qrMediaStream) {
    qrMediaStream.getTracks().forEach(t => t.stop());
    qrMediaStream = null;
  }
  scanning.value = false;
}

function stopFaceCamera() {
  if (faceMediaStream) {
    faceMediaStream.getTracks().forEach(t => t.stop());
    faceMediaStream = null;
  }
  if (faceVideoRef.value) {
    faceVideoRef.value.srcObject = null;
  }
}

function stopAllCameras() {
  stopQrScan();
  stopFaceCamera();
}

// 执行人脸识别
async function performFaceRecognition() {
  try {
    // 使用前置摄像头进行人脸识别
    faceMediaStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: 1280 },
        height: { ideal: 720 }
      }
    });
  } catch (error) {
    console.error('前置摄像头访问失败:', error);
    message.error('无法访问前置摄像头，请检查权限');
    return false;
  }

  const video = faceVideoRef.value;
  if (!video) {
    message.error('人脸识别窗口未就绪，请稍后重试');
    return false;
  }

  video.setAttribute('playsinline', 'true');
  video.muted = true;
  video.srcObject = faceMediaStream;

  try {
    await video.play();
  } catch (error) {
    console.error('视频播放失败:', error);
    message.error('视频播放失败，请重试');
    return false;
  }

  // 等待视频加载
  if (!video.videoWidth || !video.videoHeight) {
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('视频加载超时')), 5000);
        video.addEventListener(
          'loadedmetadata',
          () => {
            clearTimeout(timeout);
            resolve();
          },
          { once: true }
        );
        video.addEventListener(
          'error',
          e => {
            clearTimeout(timeout);
            reject(e);
          },
          { once: true }
        );
      });
    } catch (error) {
      console.error('视频元数据加载失败:', error);
      message.error('视频加载失败，请重试');
      return false;
    }
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    message.error('无法读取摄像内容，请稍后重试');
    return false;
  }

  const targetWidth = 640;
  const scale = targetWidth / video.videoWidth;
  canvas.width = targetWidth;
  canvas.height = Math.floor(video.videoHeight * scale);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  // 显示人脸识别提示
  let infoMessageKey: string | null = null;
  try {
    const res = await recognizeFace(canvas.toDataURL('image/jpeg', 0.85).split(',')[1]);

    // 关闭提示
    if (infoMessageKey) {
      message.destroy(infoMessageKey);
      infoMessageKey = null;
    }

    const matchedUserId = typeof res.data === 'number' ? res.data : null;
    const currentUserId = Number(authStore.userInfo.userId || 0);

    if (res.code === 200 && matchedUserId === currentUserId) {
      message.success('人脸识别成功');
      return true;
    }
    const failMessage = res.msg || '人脸识别失败，请重试';
    message.error(failMessage);
    return false;
  } catch (error) {
    // 确保关闭提示
    if (infoMessageKey) {
      message.destroy(infoMessageKey);
    }

    console.error('人脸识别失败:', error);
    if (!error.code) {
      message.error('人脸识别失败，请重试');
    }
    return false;
  } finally {
    stopFaceCamera();
  }
}

// 执行预约和签到
async function doScanCheckin() {
  if (!scanData.value) return;

  const { seatId, token, seatLabel, timeSlot, remainMinutes } = scanData.value;

  try {
    const res = await scanCheckin({ seatId, qrToken: token });
    const remain = res?.data?.remainMinutes ?? remainMinutes;
    message.success(`已成功入座 ${seatLabel}，本时间段还剩约 ${remain} 分钟`);

    // 清空数据
    scanData.value = null;
    return true;
  } catch (error: any) {
    console.error('立即就坐失败:', error);

    // 显示具体的错误信息
    let errorMsg = '立即就坐失败，请稍后重试';
    if (error?.code === 400 && error?.message) {
      errorMsg = error.message;
    } else if (error?.response?.data?.message) {
      errorMsg = error.response.data.message;
    } else if (error?.message) {
      errorMsg = error.message;
    }

    message.error(errorMsg);
    return false;
  }
}

// 扫码成功后显示确认模态框
async function handleScanSuccess(raw: string) {
  const { token, seatId } = extractToken(raw);
  stopQrScan();
  modalVisible.value = false;

  if (!token || !seatId) {
    message.error('二维码无效，未包含座位信息');
    return;
  }

  const slot = currentTimeSlot();
  if (!slot) {
    message.error('当前时间不在可用时段，无法立即就坐');
    return;
  }

  const seatLabel = await getSeatLabel(seatId);
  const slotText = timeSlotLabel(slot);

  // 计算当前时间段还剩多少分钟
  const now = dayjs();
  const today = now.startOf('day');
  const range = [
    { value: 'MORNING', end: today.add(12, 'hour') },
    { value: 'AFTERNOON', end: today.add(17, 'hour').add(30, 'minute') },
    { value: 'EVENING', end: today.add(22, 'hour') }
  ];
  const current = range.find(r => r.value === slot);
  const remainMinutes = current ? current.end.diff(now, 'minute') : 0;

  // 保存扫码数据
  scanData.value = {
    token,
    seatId,
    seatLabel,
    timeSlot: slot,
    remainMinutes
  };

  // 显示确认模态框
  Modal.confirm({
    title: '是否立即就坐？',
    content: `座位：${seatLabel}，时间段：${slotText || slot}（今日），剩余约 ${remainMinutes} 分钟`,
    async onOk() {
      // 关闭扫码模态框，打开人脸识别模态框
      modalVisible.value = false;
      faceModalVisible.value = true;

      // 等待模态框渲染完成
      await nextTick();

      // 进行人脸识别
      const faceSuccess = await performFaceRecognition();

      if (faceSuccess) {
        // 人脸识别成功，执行预约签到
        const checkinSuccess = await doScanCheckin();

        // 关闭人脸识别模态框
        faceModalVisible.value = false;

        if (!checkinSuccess) {
          // 预约失败，重新打开扫码界面
          modalVisible.value = true;
          await nextTick();
          startScan();
        }
      } else {
        // 人脸识别失败，重新打开扫码界面
        faceModalVisible.value = false;
        modalVisible.value = true;
        await nextTick();
        startScan();
      }
    },
    onCancel() {
      // 取消后清空数据
      scanData.value = null;
    }
  });
}

async function scanLoop() {
  if (!scanning.value || !videoRef.value || !detector) return;
  try {
    const results = await detector.detect(videoRef.value);
    if (results && results.length && results[0].rawValue) {
      await handleScanSuccess(results[0].rawValue);
      return;
    }
  } catch {
    // ignore and continue
  }
  rafId = requestAnimationFrame(scanLoop);
}

async function startScan() {
  stopAllCameras();
  modalVisible.value = true;

  if (scanning.value) return;
  scanning.value = true;

  try {
    qrMediaStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } }
    });
  } catch (error) {
    scanning.value = false;
    message.error('无法开启摄像头，请检查权限或使用 HTTPS');
    modalVisible.value = false;
    return;
  }

  if (videoRef.value) {
    videoRef.value.setAttribute('playsinline', 'true');
    videoRef.value.muted = true;
    videoRef.value.srcObject = qrMediaStream;
    try {
      await videoRef.value.play();
    } catch (error) {
      console.error('视频播放失败:', error);
      scanning.value = false;
      stopQrScan();
      modalVisible.value = false;
      return;
    }
  }

  if (barcodeSupported) {
    scanLoop();
    return;
  }

  try {
    zxingReader = new BrowserMultiFormatReader();
    zxingControls = await zxingReader.decodeFromVideoDevice(
      undefined,
      videoRef.value as HTMLVideoElement,
      async (result, err, controls) => {
        if (result && result.getText()) {
          zxingControls = controls;
          await handleScanSuccess(result.getText());
        }
      }
    );
  } catch (error) {
    console.warn('ZXing 扫码失败', error);
    message.error('扫码失败，请检查摄像头权限或环境');
    stopQrScan();
    modalVisible.value = false;
  }
}

onBeforeUnmount(() => {
  stopAllCameras();
});
</script>

<template>
  <ACard title="扫码立即就坐" :bordered="false">
    <div class="flex items-center gap-12px">
      <AButton type="primary" @click="startScan">扫一扫空座二维码</AButton>
      <span class="text-12px text-gray-500">扫描空座二维码，通过人脸识别后自动预约并签到，立即锁定座位。</span>
    </div>

    <!-- 扫码模态框 -->
    <AModal
      v-model:open="modalVisible"
      title="扫码空座"
      :footer="null"
      destroy-on-close
      width="360px"
      @cancel="stopAllCameras"
    >
      <div class="video-wrapper">
        <video ref="videoRef" autoplay playsinline muted class="video"></video>
      </div>
      <div class="mt-8px text-12px text-gray-500">将空座二维码对准摄像头，识别后将提示是否立即就坐。</div>
    </AModal>

    <!-- 人脸识别模态框 -->
    <AModal
      v-model:open="faceModalVisible"
      title="人脸识别"
      :footer="null"
      destroy-on-close
      width="360px"
      @cancel="stopAllCameras"
    >
      <div class="video-wrapper">
        <video ref="faceVideoRef" autoplay playsinline muted class="video"></video>
      </div>
      <div class="mt-8px text-12px text-gray-500">请正对前置摄像头完成人脸识别，通过后将自动为您预约并签到。</div>
    </AModal>
  </ACard>
</template>

<style scoped>
.video-wrapper {
  width: 100%;
  aspect-ratio: 4 / 3;
  background: #000;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid #eee;
}
.video {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
