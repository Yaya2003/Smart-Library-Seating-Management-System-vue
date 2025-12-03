<script lang="ts" setup>
import { onMounted, ref, onBeforeUnmount } from 'vue';
import { message, Modal, Tag } from 'ant-design-vue';
import dayjs from 'dayjs';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import {
  checkinReservation,
  cancelReservationByUser,
  getReservationList,
  getViolationCount
} from '@/service/api/reservation';

defineOptions({
  name: 'MyReservation'
});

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
const violationCount = ref(0);
const checkinForm = ref<{ reservationId?: number; seatId?: number; qrToken?: string }>({});

const videoRef = ref<HTMLVideoElement | null>(null);
const scanning = ref(false);
const submitting = ref(false);
let mediaStream: MediaStream | null = null;
let rafId: number | null = null;

const barcodeSupported = typeof (window as any).BarcodeDetector !== 'undefined';
const detector = barcodeSupported ? new (window as any).BarcodeDetector({ formats: ['qr_code'] }) : null;

let zxingReader: BrowserMultiFormatReader | null = null;
let zxingControls: IScannerControls | null = null;

function extractToken(raw: string) {
  if (!raw) return '';
  try {
    const url = new URL(raw);
    return url.searchParams.get('token') || raw;
  } catch {
    // raw is not a URL, return as-is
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

async function loadList() {
  loading.value = true;
  const res = await getReservationList();
  const raw = (res.data || []) as any[];

  // 默认按日期 + 时间段 + 创建时间倒序，让最新的在前面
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
  const start = (current - 1) * pageSize;
  const end = start + pageSize;
  groupedList.value = raw.slice(start, end);
  loading.value = false;
}

function handleTableChange(p: any) {
  pagination.value = { ...pagination.value, ...p };

  const raw = list.value || [];
  const { current, pageSize } = pagination.value;
  const start = (current - 1) * pageSize;
  const end = start + pageSize;
  groupedList.value = raw.slice(start, end);
}

async function loadViolation() {
  const res = await getViolationCount();
  violationCount.value = res.data || 0;
}

async function handleCancel(record: any) {
  Modal.confirm({
    title: '取消预约确认',
    content: '确认取消这条预约？开始后不可取消。',
    async onOk() {
      if (!record.reservationId) return;
      await cancelReservationByUser(record.reservationId);
      message.success('已取消预约');
      loadList();
    }
  });
}

function openCheckin(record: any) {
  const firstReservationId = record.reservationId;
  const firstSeatId = record.seatId;

  checkinForm.value = {
    reservationId: firstReservationId,
    seatId: firstSeatId,
    qrToken: ''
  };
  checkinModalVisible.value = true;
  startScan();
}

async function submitCheckin(auto = false) {
  const normalizedToken = extractToken(checkinForm.value.qrToken || '');
  checkinForm.value.qrToken = normalizedToken;
  if (!normalizedToken) {
    message.error('请先扫码或填写二维码 token');
    return;
  }
  if (submitting.value) return;

  submitting.value = true;

  try {
    await checkinReservation(checkinForm.value as any);
    message.success(auto ? '扫码成功，已自动完成签到' : '签到成功');
    checkinModalVisible.value = false;
    stopScan();
    loadList();
  } catch (error) {
    console.warn('签到失败', error);
    message.error(auto ? '自动签到失败，请重试或手动提交' : '签到失败');
  } finally {
    submitting.value = false;
  }
}

async function openCameraStream() {
  const preferRear: MediaStreamConstraints = { video: { facingMode: { ideal: 'environment' } } };

  try {
    return await navigator.mediaDevices.getUserMedia(preferRear);
  } catch (error) {
    console.warn('后置摄像头不可用，尝试前置摄像头', error);
    return await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
  }
}

async function handleScanSuccess(token: string) {
  const normalizedToken = extractToken(token);
  if (!normalizedToken) return;
  scanning.value = false;
  stopScan();
  checkinForm.value.qrToken = normalizedToken;
  message.success('扫码成功，正在为您签到...');
  await submitCheckin(true);
}

async function startScan() {
  stopScan();
  if (scanning.value) return;

  scanning.value = true;

  try {
    mediaStream = await openCameraStream();
  } catch (error) {
    scanning.value = false;
    console.warn('摄像头打开失败', error);
    message.error('无法访问摄像头，请检查权限或使用 HTTPS');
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

  // ZXing 扫码方案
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
    scanning.value = false;
    message.error('扫描失败，请检查摄像头权限或网络环境');
    stopScan();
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

async function scanLoop() {
  if (!scanning.value || !videoRef.value || !detector) return;
  try {
    const results = await detector.detect(videoRef.value);
    if (results && results.length && results[0].rawValue) {
      await handleScanSuccess(results[0].rawValue);
      return;
    }
  } catch {
    // continue
  }
  rafId = requestAnimationFrame(scanLoop);
}

const recordKey = (row: any) => row.reservationId;

function slotStartTime(slot?: string) {
  const map: Record<string, string> = {
    MORNING: '08:00',
    AFTERNOON: '12:30',
    EVENING: '18:00'
  };
  return map[slot || ''] || '';
}

function canCancel(record: any) {
  if (!record || record.status !== 'PENDING') return false;

  const now = dayjs();
  const dateStr = record.date as string | undefined;
  const slot = record.timeSlot as string | undefined;
  if (!dateStr || !slot) return true;

  const startTime = slotStartTime(slot);
  if (!startTime) return true;

  const slotStart = dayjs(`${dateStr} ${startTime}`);
  const slotBasedExpire = slotStart.add(30, 'minute');

  const expiresAt = record.expiresAt ? dayjs(record.expiresAt) : null;
  const advanceReservation = expiresAt && expiresAt.isValid() && expiresAt.isSame(slotBasedExpire);

  if (advanceReservation) {
    // 提前预约：必须在开始前 >=10 分钟取消
    const lastCancelTime = slotStart.subtract(10, 'minute');
    return !now.isAfter(lastCancelTime);
  }

  const created = record.createAt ? dayjs(record.createAt) : null;
  if (created && created.isValid()) {
    // 网站即时预约：开始时间视为预约后 30 分钟；提前 10 分钟即“预约后 20 分钟”
    const lastCancelTime = created.add(20, 'minute');
    return !now.isAfter(lastCancelTime);
  }

  return true;
}

onMounted(() => {
  loadList();
  loadViolation();
});

onBeforeUnmount(() => {
  stopScan();
});
</script>

<template>
  <div class="min-h-500px flex-col-stretch gap-16px overflow-hidden lt-sm:overflow-auto">
    <ACard title="我的预约" :bordered="false">
      <div class="text-12px text-gray-500 mb-8px">
        当前违约次数：{{ violationCount }}（达到 3 次将封禁 7 天，请按时签到）
      </div>

      <ATable
        :data-source="groupedList"
        :loading="loading"
        :row-key="recordKey"
        :pagination="pagination"
        @change="handleTableChange"
        :scroll="{ x: 'max-content', y: 360 }"
      >
        <ATableColumn title="日期" key="date" data-index="date" />

        <ATableColumn title="时间段" key="timeSlot" data-index="timeSlot">
          <template #default="{ text }">
            {{ timeSlotLabel(text) }}
          </template>
        </ATableColumn>

        <ATableColumn title="阅览室" key="roomName" data-index="roomName" />

        <ATableColumn title="座位" key="seatName" data-index="seatName" />

        <ATableColumn title="状态" key="status" data-index="status">
          <template #default="{ text }">
            <Tag :color="statusTag(text).color">{{ statusTag(text).text }}</Tag>
          </template>
        </ATableColumn>

        <ATableColumn title="创建时间" key="createAt" data-index="createAt">
          <template #default="{ text }">
            {{ formatDate(text) }}
          </template>
        </ATableColumn>

        <ATableColumn title="操作" key="actions">
          <template #default="{ record }">
            <template v-if="record.status === 'PENDING'">
              <a style="margin-right: 12px" @click="openCheckin(record)">扫码签到</a>
              <a v-if="canCancel(record)" @click="handleCancel(record)">取消</a>
              <span v-else style="color: #999">距开始不足 10 分钟，无法取消</span>
            </template>

            <span v-else-if="record.status === 'BREACH'" style="color: #faad14">已违约</span>
            <span v-else-if="record.status === 'RELEASED'" style="color: #999">已释放</span>
            <span v-else-if="record.status === 'CANCELLED'" style="color: #999">已取消</span>

            <span v-else>-</span>
          </template>
        </ATableColumn>
      </ATable>
    </ACard>

    <AModal
      v-model:open="checkinModalVisible"
      title="扫码签到"
      @ok="submitCheckin"
      ok-text="签到"
      cancel-text="关闭"
      @cancel="stopScan"
      destroy-on-close
    >
      <div>
        <div class="video-wrapper">
          <video ref="videoRef" autoplay playsinline muted class="video"></video>
        </div>

        <div class="text-12px text-gray-500 mt-8px">
          将座位二维码对准摄像头，识别成功会自动完成签到。
          当前使用：{{ barcodeSupported ? '浏览器原生扫码' : 'ZXing 兼容扫描' }}
        </div>
      </div>

      <AForm layout="vertical" class="mt-8px">
        <AFormItem label="二维码 token（扫码失败可手动填写）">
          <AInput
            v-model:value="checkinForm.qrToken"
            placeholder="扫码成功将自动填入"
          />
        </AFormItem>
      </AForm>

      <p class="text-gray-500 text-12px mt-8px">
        提示：需在预约开始后 30 分钟内签到，超时将自动释放并计入违约次数。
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
</style>
