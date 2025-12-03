<script setup lang="ts">
import { ref, onBeforeUnmount } from 'vue';
import dayjs from 'dayjs';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { Modal, message } from 'ant-design-vue';
import { scanCheckin } from '@/service/api/reservation';
import { getSeatDetail } from '@/service/api/seat';

const scanning = ref(false);
const modalVisible = ref(false);
const videoRef = ref<HTMLVideoElement | null>(null);
let mediaStream: MediaStream | null = null;
let rafId: number | null = null;
let zxingReader: BrowserMultiFormatReader | null = null;
let zxingControls: IScannerControls | null = null;

const barcodeSupported = typeof (window as any).BarcodeDetector !== 'undefined';
const detector = barcodeSupported ? new (window as any).BarcodeDetector({ formats: ['qr_code'] }) : null;
const seatLabelCache = new Map<number, string>();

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
    { value: 'AFTERNOON', start: today.add(12, 'hour').add(30, 'minute'), end: today.add(17, 'hour').add(30, 'minute') },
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
      seat.name ||
      (seat.rowNo != null && seat.colNo != null ? `${seat.rowNo}排第${seat.colNo}列` : `座位 ${seatId}`);
    seatLabelCache.set(seatId, label);
    return label;
  } catch {
    return `座位 ${seatId}`;
  }
}

function stopScan() {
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
  if (mediaStream) {
    mediaStream.getTracks().forEach(t => t.stop());
    mediaStream = null;
  }
  scanning.value = false;
}

async function handleScanSuccess(raw: string) {
  const { token, seatId } = extractToken(raw);
  stopScan();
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

  Modal.confirm({
    title: '是否立即就坐？',
    content: `座位：${seatLabel}，时间段：${slotText || slot}（今日），剩余约 ${remainMinutes} 分钟`,
    async onOk() {
      try {
        const res = await scanCheckin({ seatId, qrToken: token });
        const remain = res?.data?.remainMinutes ?? remainMinutes;
        message.success(`已入座，本时间段还剩约 ${remain} 分钟`);
      } catch (error) {
        console.warn('立即就坐失败', error);
        message.error('立即就坐失败，请稍后重试');
      }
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
  stopScan();
  modalVisible.value = true;
  if (scanning.value) return;
  scanning.value = true;
  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({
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
    videoRef.value.srcObject = mediaStream;
    await videoRef.value.play();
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
    stopScan();
    modalVisible.value = false;
  }
}

onBeforeUnmount(() => {
  stopScan();
});
</script>


<template>
  <ACard title="扫码立即就坐" :bordered="false">
    <div class="flex items-center gap-12px">
      <AButton type="primary" @click="startScan">扫一扫空座二维码</AButton>
      <span class="text-12px text-gray-500">扫描空座二维码，确认后将自动预约并签到，立即锁定座位。</span>
    </div>

    <AModal
      v-model:open="modalVisible"
      title="扫码空座"
      :footer="null"
      destroy-on-close
      width="360px"
      @cancel="stopScan"
    >
      <div class="video-wrapper">
        <video ref="videoRef" autoplay playsinline muted class="video"></video>
      </div>
      <div class="text-12px text-gray-500 mt-8px">
        将空座二维码对准摄像头，识别后将提示是否立即就坐。
      </div>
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
