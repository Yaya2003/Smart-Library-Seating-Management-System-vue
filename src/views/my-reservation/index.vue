<script lang="ts" setup>
import { nextTick, onBeforeUnmount, onMounted, ref, computed } from 'vue';
import { Modal, Tag, message } from 'ant-design-vue';
import dayjs from 'dayjs';
import type { IScannerControls } from '@zxing/browser';
import { BrowserMultiFormatReader } from '@zxing/browser';
import {
  cancelReservationByUser,
  checkinReservation,
  getReservationList,
  getViolationCount
} from '@/service/api/reservation';
import { useAuthStore } from '@/store/modules/auth';

defineOptions({
  name: 'MyReservation'
});

const authStore = useAuthStore();

const loading = ref(false);
const list = ref<any[]>([]);
const groupedList = ref<any[]>([]);

const pagination = ref({
  current: 1,
  pageSize: 10,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true
});

const checkinModalVisible = ref(false);
const faceModalVisible = ref(false);
const violationCount = ref(0);

const checkinForm = ref<{
  reservationId?: number;
  seatId?: number;
  qrToken?: string;
}>({});

const videoRef = ref<HTMLVideoElement | null>(null);
const faceVideoRef = ref<HTMLVideoElement | null>(null);

const scanning = ref(false);
const submitting = ref(false);
let qrMediaStream: MediaStream | null = null;
let faceMediaStream: MediaStream | null = null;
let rafId: number | null = null;
let faceTimerId: number | null = null;
let scanStopping = false;
let isComponentMounted = true;

const barcodeSupported = typeof (window as any).BarcodeDetector !== 'undefined';
const detector = barcodeSupported ? new (window as any).BarcodeDetector({ formats: ['qr_code'] }) : null;

let zxingReader: BrowserMultiFormatReader | null = null;
let zxingControls: IScannerControls | null = null;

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

    ws.addEventListener('open', () => ws.send(imageBase64));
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
  if (!raw) return '';
  try {
    const url = new URL(raw);
    return url.searchParams.get('token') || raw;
  } catch {
    return raw;
  }
}

function timeSlotLabel(slot?: string) {
  const map: Record<string, string> = {
    MORNING: '上午 08:00-12:00',
    AFTERNOON: '下午 12:30-17:30',
    EVENING: '晚上 18:00-22:00'
  };
  return map[slot || ''] || slot || '';
}

function statusTag(status: string) {
  const map: Record<string, { color: string; text: string }> = {
    PENDING: { color: 'processing', text: '待签到' },
    CHECKED_IN: { color: 'success', text: '已签到' },
    RELEASED: { color: 'default', text: '已释放' },
    BREACH: { color: 'error', text: '违约' },
    CANCELLED: { color: 'warning', text: '已取消' }
  };
  return map[status] || { color: 'default', text: status };
}

function formatDate(text: any) {
  if (!text) return '';
  const parsed = dayjs(text, ['YYYY-MM-DDTHH:mm:ss', 'MMM D, YYYY, h:mm:ss A'], 'en', true);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm') : '';
}

function canCancel(record: any) {
  if (!record.date || !record.timeSlot) return false;

  const now = dayjs();
  const today = now.format('YYYY-MM-DD');

  if (record.date === today) {
    const timeSlot = record.timeSlot;
    const currentHour = now.hour();

    const slotStartTimes: Record<string, number> = {
      MORNING: 8,
      AFTERNOON: 12.5,
      EVENING: 18
    };

    const slotStartHour = slotStartTimes[timeSlot];
    if (slotStartHour !== undefined) {
      const currentMinutes = now.hour() * 60 + now.minute();
      const slotStartMinutes = Math.floor(slotStartHour) * 60 + (slotStartHour % 1) * 60;
      return slotStartMinutes - currentMinutes > 30;
    }
  }

  return true;
}

async function loadList() {
  if (!isComponentMounted) return;

  loading.value = true;
  try {
    const res = await getReservationList();
    const raw = (res.data || []) as any[];

    raw.sort((a, b) => {
      const dateA = a.date || '';
      const dateB = b.date || '';
      if (dateA !== dateB) return dateA > dateB ? -1 : 1;

      const slotOrder: Record<string, number> = { MORNING: 1, AFTERNOON: 2, EVENING: 3 };
      const slotA = slotOrder[a.timeSlot] ?? 0;
      const slotB = slotOrder[b.timeSlot] ?? 0;
      if (slotA !== slotB) return slotB - slotA;

      const tA = a.createAt || a.expiresAt || '';
      const tB = b.createAt || b.expiresAt || '';
      return tA > tB ? -1 : 1;
    });

    list.value = raw;
    pagination.value.total = raw.length;

    const { current, pageSize } = pagination.value;
    groupedList.value = raw.slice((current - 1) * pageSize, current * pageSize);
  } catch (error) {
    console.error('加载预约列表失败:', error);
    if (error?.message) {
      message.error(error.message);
    }
  } finally {
    loading.value = false;
  }
}

function handleTableChange(p: any) {
  if (!isComponentMounted) return;

  pagination.value = { ...pagination.value, ...p };
  const { current, pageSize } = pagination.value;
  groupedList.value = list.value.slice((current - 1) * pageSize, current * pageSize);
}

async function loadViolation() {
  if (!isComponentMounted) return;

  try {
    const res = await getViolationCount();
    violationCount.value = res.data || 0;
  } catch (error) {
    console.error('加载违约次数失败:', error);
    if (error?.message) {
      message.error(error.message);
    }
  }
}

async function handleCancel(record: any) {
  Modal.confirm({
    title: '取消预约确认',
    content: '确认取消这条预约？开始后不可取消。',
    async onOk() {
      if (!record.reservationId) return;
      try {
        await cancelReservationByUser(record.reservationId);
        message.success('已取消预约');
        loadList();
      } catch (error) {
        console.error('取消预约失败:', error);
        if (error?.message) {
          message.error(error.message);
        } else {
          message.error('取消预约失败');
        }
      }
    }
  });
}

function openCheckin(record: any) {
  checkinForm.value = { reservationId: record.reservationId, seatId: record.seatId, qrToken: '' };
  checkinModalVisible.value = true;
  faceModalVisible.value = false;

  nextTick(() => {
    startScan();
  });
}

async function submitCheckin(auto = false) {
  const normalizedToken = extractToken(checkinForm.value.qrToken || '');
  if (!normalizedToken) {
    message.error('请先扫码或填写二维码 token');
    return;
  }

  checkinForm.value.qrToken = normalizedToken;
  if (submitting.value) return;

  submitting.value = true;

  try {
    checkinModalVisible.value = false;
    faceModalVisible.value = true;
    await nextTick();
    await startFaceRecognitionAndCheckin(auto);
  } catch (error) {
    console.error('签到失败:', error);
    if (error?.message) {
      message.error(error.message);
    } else {
      message.error('签到失败，请重试');
    }
    faceModalVisible.value = false;
    checkinModalVisible.value = true;
  } finally {
    submitting.value = false;
  }
}

async function doCheckinRequest(auto = false) {
  console.log('执行签到请求，参数:', checkinForm.value);

  try {
    // 调用签到API - 会自动显示消息（成功或失败）
    const response = await checkinReservation(checkinForm.value as any);

    // 如果能执行到这里，说明签到成功（code === 200）
    console.log('签到成功，响应:', response);

    // 关闭模态框
    checkinModalVisible.value = false;
    faceModalVisible.value = false;

    // 刷新列表
    loadList();

    return response;
  } catch (error) {
    console.error('签到请求失败详情:', error);
    // 错误消息已经在 checkinReservation 中自动显示了

    // 界面切换逻辑
    faceModalVisible.value = false;
    checkinModalVisible.value = true;

    throw error;
  } finally {
    stopAllCameras();
  }
}

async function startFaceRecognitionAndCheckin(auto = false) {
  // 先停止所有摄像头
  stopAllCameras();

  let infoMessageKey: string | null = null;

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
    faceModalVisible.value = false;
    checkinModalVisible.value = true;
    return;
  }

  const video = faceVideoRef.value;
  if (!video) {
    message.error('人脸识别窗口未就绪，请稍后重试');
    faceModalVisible.value = false;
    checkinModalVisible.value = true;
    return;
  }

  video.setAttribute('playsinline', 'true');
  video.muted = true;
  video.srcObject = faceMediaStream;

  try {
    await video.play();
  } catch (error) {
    console.error('视频播放失败:', error);
    message.error('视频播放失败，请重试');
    faceModalVisible.value = false;
    checkinModalVisible.value = true;
    return;
  }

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
      faceModalVisible.value = false;
      checkinModalVisible.value = true;
      return;
    }
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    message.error('无法读取摄像内容，请稍后重试');
    faceModalVisible.value = false;
    checkinModalVisible.value = true;
    return;
  }

  const targetWidth = 640;
  const scale = targetWidth / video.videoWidth;
  canvas.width = targetWidth;
  canvas.height = Math.floor(video.videoHeight * scale);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  try {
    const res = await recognizeFace(canvas.toDataURL('image/jpeg', 0.85).split(',')[1]);

    // 识别完成，先关闭提示
    if (infoMessageKey) {
      message.destroy(infoMessageKey);
      infoMessageKey = null;
    }

    const matchedUserId = typeof res.data === 'number' ? res.data : null;
    const currentUserId = Number(authStore.userInfo.userId || 0);

    if (res.code === 200 && matchedUserId === currentUserId) {
      // 人脸识别成功，执行签到
      await doCheckinRequest(auto);
    } else {
      // 人脸识别失败
      const failMessage = res.msg || '人脸识别失败，请重试';
      message.error(failMessage);
      faceModalVisible.value = false;
      checkinModalVisible.value = true;
    }
  } catch (error) {
    console.error('人脸识别失败:', error);

    // 发生错误，先关闭提示
    if (infoMessageKey) {
      message.destroy(infoMessageKey);
      infoMessageKey = null;
    }

    // 只显示非API错误的通用消息
    if (!error.code) {
      message.error('人脸识别失败，请重试');
    }
    faceModalVisible.value = false;
    checkinModalVisible.value = true;
  } finally {
    // 确保提示被关闭
    if (infoMessageKey) {
      message.destroy(infoMessageKey);
      infoMessageKey = null;
    }
    stopAllCameras();
  }
}

async function handleScanSuccessAfterQr(raw: string) {
  if (!isComponentMounted) return;

  const normalizedToken = extractToken(raw);
  if (!normalizedToken) return;

  scanning.value = false;
  checkinForm.value.qrToken = normalizedToken;
  stopScan();

  message.success('扫码成功，3 秒后启动人脸识别...');

  if (faceTimerId) clearTimeout(faceTimerId);
  faceTimerId = window.setTimeout(async () => {
    if (!isComponentMounted) return;

    checkinModalVisible.value = false;
    faceModalVisible.value = true;
    await nextTick();
    await startFaceRecognitionAndCheckin(true);
  }, 3000);
}

async function startScan() {
  if (!isComponentMounted) return;

  stopScan();
  if (scanning.value) return;
  scanning.value = true;

  try {
    qrMediaStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      }
    });
  } catch (error) {
    console.error('摄像头访问失败:', error);
    scanning.value = false;
    message.error('无法访问摄像头，请检查权限或使用 HTTPS');
    return;
  }

  if (videoRef.value && qrMediaStream) {
    videoRef.value.setAttribute('playsinline', 'true');
    videoRef.value.muted = true;
    videoRef.value.srcObject = qrMediaStream;

    try {
      await videoRef.value.play();
    } catch (error) {
      console.error('视频播放失败:', error);
      scanning.value = false;
      stopScan();
      return;
    }
  }

  if (barcodeSupported) {
    return scanLoop();
  }

  try {
    zxingReader = new BrowserMultiFormatReader();
    if (videoRef.value) {
      zxingControls = await zxingReader.decodeFromVideoDevice(
        undefined,
        videoRef.value,
        async (result, _, controls) => {
          if (result?.getText()) {
            zxingControls = controls;
            await handleScanSuccessAfterQr(result.getText());
          }
        }
      );
    }
  } catch (error) {
    console.error('扫描失败:', error);
    scanning.value = false;
    stopScan();
    message.error('扫描失败，请检查网络或摄像头');
  }
}

async function scanLoop() {
  if (!isComponentMounted || !scanning.value || !videoRef.value || !detector) {
    return;
  }

  try {
    const results = await detector.detect(videoRef.value);
    if (results?.length && results[0].rawValue) {
      await handleScanSuccessAfterQr(results[0].rawValue);
      return;
    }
  } catch (error) {
    // 忽略检测错误，继续扫描
  }

  if (scanning.value) {
    rafId = requestAnimationFrame(scanLoop);
  }
}

function stopScan() {
  if (scanStopping) return;
  scanStopping = true;

  if (faceTimerId) {
    clearTimeout(faceTimerId);
    faceTimerId = null;
  }

  if (zxingControls) {
    try {
      zxingControls.stop?.();
    } catch (error) {
      console.error('停止 ZXing 控制失败:', error);
    }
    zxingControls = null;
  }

  if (zxingReader) {
    try {
      zxingReader.reset?.();
    } catch (error) {
      console.error('重置 ZXing 阅读器失败:', error);
    }
    zxingReader = null;
  }

  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }

  if (qrMediaStream) {
    qrMediaStream.getTracks().forEach(track => {
      try {
        track.stop();
      } catch (error) {
        console.error('停止摄像头轨道失败:', error);
      }
    });
    qrMediaStream = null;
  }

  if (videoRef.value) {
    videoRef.value.srcObject = null;
  }

  scanning.value = false;
  scanStopping = false;
}

function stopFaceCamera() {
  if (faceMediaStream) {
    faceMediaStream.getTracks().forEach(track => {
      try {
        track.stop();
      } catch (error) {
        console.error('停止人脸识别摄像头轨道失败:', error);
      }
    });
    faceMediaStream = null;
  }

  if (faceVideoRef.value) {
    faceVideoRef.value.srcObject = null;
  }
}

function stopAllCameras() {
  stopScan();
  stopFaceCamera();
}

onMounted(() => {
  isComponentMounted = true;
  loadList();
  loadViolation();
});

onBeforeUnmount(() => {
  isComponentMounted = false;
  stopAllCameras();
});
</script>

<template>
  <div class="min-h-500px flex-col-stretch gap-16px overflow-hidden lt-sm:overflow-auto">
    <ACard title="我的预约" :bordered="false">
      <div class="mb-8px text-12px text-gray-500">
        当前违约次数：{{ violationCount }}（达到 3 次将封禁 7 天，请按时签到）
      </div>

      <div class="mobile-only mb-16px">
        <div v-for="record in groupedList" :key="record.reservationId || record.id" class="mobile-card">
          <div class="card-row">
            <span class="card-label">日期</span>
            <span class="card-value">{{ record.date }}</span>
          </div>
          <div class="card-row">
            <span class="card-label">时间段</span>
            <span class="card-value">{{ timeSlotLabel(record.timeSlot) }}</span>
          </div>
          <div class="card-row">
            <span class="card-label">阅览室</span>
            <span class="card-value">{{ record.roomName }}</span>
          </div>
          <div class="card-row">
            <span class="card-label">座位</span>
            <span class="card-value">{{ record.seatName }}</span>
          </div>
          <div class="card-row">
            <span class="card-label">状态</span>
            <span class="card-value">
              <Tag :color="statusTag(record.status).color" size="small">
                {{ statusTag(record.status).text }}
              </Tag>
            </span>
          </div>
          <div class="card-row">
            <span class="card-label">创建时间</span>
            <span class="card-value">{{ formatDate(record.createAt) }}</span>
          </div>
          <div class="card-row actions">
            <span class="card-label">操作</span>
            <div class="action-buttons">
              <template v-if="record.status === 'PENDING'">
                <AButton
                  size="small"
                  type="primary"
                  @click="openCheckin(record)"
                  class="action-btn mobile-btn"
                  block
                >
                  扫码签到
                </AButton>

                <AButton
                  v-if="canCancel(record)"
                  size="small"
                  type="default"
                  danger
                  @click="handleCancel(record)"
                  class="action-btn mobile-btn"
                  block
                >
                  取消预约
                </AButton>

                <div v-else class="cancel-hint mobile-hint">
                  距开始不足30分钟，无法取消
                </div>
              </template>

              <div v-else-if="record.status === 'BREACH'" class="status-text mobile-status breach">
                已违约
              </div>
              <div v-else-if="record.status === 'RELEASED'" class="status-text mobile-status released">
                已释放
              </div>
              <div v-else-if="record.status === 'CANCELLED'" class="status-text mobile-status cancelled">
                已取消
              </div>
              <div v-else class="status-text mobile-status">-</div>
            </div>
          </div>
        </div>

        <div class="mobile-pagination">
          <APagination
            v-model:current="pagination.current"
            v-model:pageSize="pagination.pageSize"
            :total="pagination.total"
            :show-size-changer="true"
            :show-quick-jumper="false"
            size="small"
            simple
            @change="handleTableChange"
          />
        </div>
      </div>

      <div class="desktop-only">
        <ATable
          :data-source="groupedList"
          :loading="loading"
          :row-key="(record: any) => record.reservationId || record.id"
          :pagination="pagination"
          :scroll="{ x: 'max-content', y: 360 }"
          @change="handleTableChange"
        >
          <ATableColumn title="日期" data-index="date" />
          <ATableColumn title="时间段" data-index="timeSlot">
            <template #default="{ text }">
              {{ timeSlotLabel(text) }}
            </template>
          </ATableColumn>
          <ATableColumn title="阅览室" data-index="roomName" />
          <ATableColumn title="座位" data-index="seatName" />
          <ATableColumn title="状态" data-index="status">
            <template #default="{ text }">
              <Tag :color="statusTag(text).color">{{ statusTag(text).text }}</Tag>
            </template>
          </ATableColumn>
          <ATableColumn title="创建时间" data-index="createAt">
            <template #default="{ text }">
              {{ formatDate(text) }}
            </template>
          </ATableColumn>
          <ATableColumn title="操作" width="160px">
            <template #default="{ record }">
              <div class="action-buttons">
                <template v-if="record.status === 'PENDING'">
                  <AButton
                    size="small"
                    type="link"
                    @click="openCheckin(record)"
                    class="action-btn desktop-btn"
                  >
                    扫码签到
                  </AButton>

                  <AButton
                    v-if="canCancel(record)"
                    size="small"
                    type="link"
                    danger
                    @click="handleCancel(record)"
                    class="action-btn desktop-btn"
                  >
                    取消
                  </AButton>

                  <div v-else class="cancel-hint desktop-hint">
                    距开始不足30分钟
                  </div>
                </template>

                <div v-else-if="record.status === 'BREACH'" class="status-text desktop-status breach">
                  已违约
                </div>
                <div v-else-if="record.status === 'RELEASED'" class="status-text desktop-status released">
                  已释放
                </div>
                <div v-else-if="record.status === 'CANCELLED'" class="status-text desktop-status cancelled">
                  已取消
                </div>
                <div v-else class="status-text desktop-status">-</div>
              </div>
            </template>
          </ATableColumn>
        </ATable>
      </div>
    </ACard>

    <AModal
      v-model:open="checkinModalVisible"
      title="扫码签到"
      ok-text="签到"
      cancel-text="关闭"
      :destroy-on-close="true"
      :mask-closable="false"
      @ok="submitCheckin"
      @cancel="stopAllCameras"
      class="checkin-modal"
    >
      <div>
        <div class="video-wrapper">
          <video ref="videoRef" autoplay playsinline muted class="video"></video>
        </div>
        <div class="mt-8px text-12px text-gray-500">
          将座位二维码对准摄像头，识别成功会自动填入 token。
          <br />
          当前使用：{{ barcodeSupported ? '浏览器原生扫码' : 'ZXing 兼容扫描' }}
          <br />
          摄像头：后置摄像头
        </div>
      </div>

      <AForm layout="vertical" class="mt-8px">
        <AFormItem label="二维码 token（扫码失败可手动填写）">
          <AInput v-model:value="checkinForm.qrToken" placeholder="扫码成功将自动填入" />
        </AFormItem>
      </AForm>

      <p class="mt-8px text-12px text-gray-500">提示：需在预约开始后 30 分钟内签到，否则将自动释放并计入违约次数。</p>
    </AModal>

    <AModal
      v-model:open="faceModalVisible"
      title="人脸识别"
      :footer="null"
      :destroy-on-close="true"
      :mask-closable="false"
      @cancel="stopAllCameras"
      class="face-modal"
    >
      <div class="video-wrapper">
        <video ref="faceVideoRef" autoplay playsinline muted class="video"></video>
      </div>
      <p class="mt-8px text-12px text-gray-500">
        请正对前置摄像头完成本人脸识别，通过后将自动完成签到。
        <br />
        摄像头：前置摄像头
      </p>
    </AModal>
  </div>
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

/* 移动端卡片式布局 */
.mobile-only {
  display: none;
}

.mobile-card {
  background: #fff;
  border-radius: 12px;
  padding: 16px;
  margin-bottom: 12px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.06);
  border: 1px solid #f0f0f0;
}

.card-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid #f5f5f5;
}

.card-row:last-child {
  border-bottom: none;
}

.card-row.actions {
  align-items: flex-start;
}

.card-label {
  font-weight: 500;
  color: #666;
  min-width: 80px;
  margin-right: 12px;
  font-size: 14px;
}

.card-value {
  flex: 1;
  text-align: right;
  font-size: 14px;
  color: #333;
}

.action-buttons {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}

/* 移动端按钮样式 */
.mobile-btn {
  padding: 10px 16px;
  height: auto;
  min-height: 44px;
  font-size: 15px;
  border-radius: 8px;
  text-align: center;
  font-weight: 500;
}

.mobile-hint {
  color: #999;
  font-size: 13px;
  padding: 8px 12px;
  text-align: center;
  background: #fafafa;
  border-radius: 6px;
  line-height: 1.4;
}

.mobile-status {
  padding: 8px 12px;
  font-size: 14px;
  text-align: center;
  border-radius: 6px;
  background: #fafafa;
}

/* 桌面端按钮样式 */
.desktop-btn {
  padding: 4px 8px;
  height: auto;
  min-height: 32px;
  font-size: 14px;
  border-radius: 4px;
  text-align: center;
}

.desktop-hint {
  color: #999;
  font-size: 12px;
  padding: 4px 8px;
  text-align: center;
}

.desktop-status {
  color: #999;
  padding: 4px 8px;
  font-size: 14px;
}

/* 状态颜色 */
.breach {
  color: #faad14;
}

.released,
.cancelled {
  color: #999;
}

/* 移动端分页 */
.mobile-pagination {
  margin-top: 16px;
  display: flex;
  justify-content: center;
  padding: 12px 0;
}

/* 模态框优化 */
:deep(.checkin-modal .ant-modal-footer),
:deep(.face-modal .ant-modal-footer) {
  display: flex;
  gap: 12px;
  padding: 16px 24px;
}

:deep(.checkin-modal .ant-modal-footer .ant-btn),
:deep(.face-modal .ant-modal-footer .ant-btn) {
  flex: 1;
  min-height: 44px;
  font-size: 16px;
  font-weight: 500;
  border-radius: 8px;
}

/* 响应式设计 */
@media (max-width: 768px) {
  .mobile-only {
    display: block;
  }

  .desktop-only {
    display: none;
  }

  /* 模态框在移动端优化 */
  :deep(.checkin-modal .ant-modal),
  :deep(.face-modal .ant-modal) {
    max-width: calc(100vw - 32px);
    margin: 16px auto;
  }

  :deep(.checkin-modal .ant-modal-body),
  :deep(.face-modal .ant-modal-body) {
    padding: 20px;
  }

  :deep(.checkin-modal .ant-modal-footer),
  :deep(.face-modal .ant-modal-footer) {
    padding: 16px 20px;
  }

  :deep(.checkin-modal .ant-modal-footer .ant-btn),
  :deep(.face-modal .ant-modal-footer .ant-btn) {
    min-height: 48px;
    font-size: 16px;
  }
}

@media (min-width: 769px) {
  .mobile-only {
    display: none;
  }

  .desktop-only {
    display: block;
  }
}
</style>
