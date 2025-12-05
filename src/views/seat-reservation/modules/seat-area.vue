<script lang="ts" setup>
import type { SelectProps } from 'ant-design-vue';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { Modal, Tag, message } from 'ant-design-vue';
import { getFloors, getRoomsByReservation } from '@/service/api/room';
import { listSeats } from '@/service/api/seat';
import {
  batchSaveReservationAdmin,
  getActiveReservationCount,
  getReservationList,
  getViolationCount,
  saveReservation
} from '@/service/api/reservation';
import { useAuthStore } from '@/store/modules/auth';

defineOptions({
  name: 'SeatArea'
});
const myReservedSeatIds = ref<Set<number>>(new Set());
const floors = ref<number[]>([]);
const floorValue = ref<number>();
const rooms = ref<any[]>([]);
const roomOptions = ref<SelectProps['options']>([]);
const selectedRoomId = ref<number>();
const tableData = ref<number[][]>([]);
const seats = ref<any[]>([]);
const selectedSeats = ref<any[]>([]);
const date = ref<Dayjs>(dayjs());
const seatLoading = ref(false);
const timeSlot = ref('MORNING');
const activeCount = ref(0);
const violationCount = ref(0);
const authStore = useAuthStore();
const myUserId = computed(() => Number(authStore.userInfo.userId || 0));
const isAdminUser = computed(() => {
  const roles: string[] = (authStore.userInfo.roles || []) as string[];
  return roles.includes('R_ADMIN') || roles.includes('R_TEACHER') || roles.includes('R_SUPER');
});
const socket = ref<WebSocket | null>(null);
const reconnectTimer = ref<number>();
const wsBase = resolveWsBase();
const dateKey = computed(() => date.value.format('YYYY-MM-DD'));

// 添加缩放相关变量
const seatTableScale = ref(1);
const isMobileZooming = ref(false);
const mobileStartDistance = ref(0);
const mobileStartScale = ref(1);

const timeSlotOptions = [
  { label: '上午 08:00-12:00', value: 'MORNING', end: '12:00' },
  { label: '下午 12:30-17:30', value: 'AFTERNOON', end: '17:30' },
  { label: '晚上 18:00-22:00', value: 'EVENING', end: '22:00' }
];

function resolveWsBase() {
  // When page is HTTPS, force same-origin WSS to avoid mixed-content blocking.
  const pageOrigin = window.location.origin;
  const isDev = import.meta.env.DEV;

  // 开发环境：走同源代理路径，Vite 代理会把 /proxy-default/ws/** 转给后端，保持 WSS 同源，避免混合内容
  if (isDev) {
    const protocol = pageOrigin.startsWith('https') ? 'wss' : 'ws';
    return `${pageOrigin.replace(/^https?/, protocol)}/proxy-default/ws/reservation`;
  }

  // 非开发：按后端基地址推导
  const rawBase = (import.meta.env.VITE_SERVICE_BASE_URL as string) || '';
  const base = rawBase.startsWith('http') ? rawBase : `${pageOrigin}${rawBase || ''}`;
  const protocol = base.startsWith('https') ? 'wss' : 'ws';
  return `${base.replace(/^https?/, protocol).replace(/\/$/, '')}/ws/reservation`;
}

const disabledDate = (current: Dayjs) => {
  const today = dayjs().startOf('day');
  const target = current.startOf('day');
  return target.isBefore(today) || target.isAfter(today.add(7, 'day'));
};

const needChangePassword = computed(() => authStore.userInfo.defaultPassword === true);
const needRegisterFace = computed(() => authStore.userInfo.faceInfo !== 1);

const canReserve = computed(() => {
  if (isAdminUser.value) return true;
  return !needChangePassword.value && !needRegisterFace.value && activeCount.value === 0;
});
const availableTimeOptions = computed(() => {
  const today = dayjs().startOf('day');
  const isToday = date.value.startOf('day').isSame(today);
  const now = dayjs();
  return timeSlotOptions.map(opt => {
    const [h, m] = opt.end.split(':').map(n => Number(n));
    const endTime = today.add(h, 'hour').add(m, 'minute');
    const disabled = isToday && now.isAfter(endTime);
    return { ...opt, disabled };
  });
});

function updateDefaultTimeSlot() {
  const available = availableTimeOptions.value;
  const first = available.find(item => !item.disabled) || available[available.length - 1];
  if (first && timeSlot.value !== first.value) {
    timeSlot.value = first.value;
  }
}

async function reloadRoomsAndSeats() {
  seatLoading.value = true;
  try {
    await loadRooms();
    await loadSeats();
    // 重置缩放
    resetSeatZoom();
  } finally {
    seatLoading.value = false;
  }
}

async function loadFloorsAndRooms() {
  const res = await getFloors();
  floors.value = res.data || [];
  floorValue.value = floors.value[0];
  await reloadRoomsAndSeats();
}

function parseSeatInfo(seatInfo: any): number[][] {
  try {
    return typeof seatInfo === 'string' ? JSON.parse(seatInfo) : seatInfo || [];
  } catch (error) {
    return [];
  }
}

async function loadRooms() {
  const res = await getRoomsByReservation({
    floor: floorValue.value,
    date: dateKey.value,
    time: timeSlot.value
  });

  rooms.value = res.data || [];
  roomOptions.value = rooms.value.map((r: any) => ({ label: r.roomName, value: r.roomId }));

  if (rooms.value.length > 0) {
    if (!selectedRoomId.value || !rooms.value.find(r => r.roomId === selectedRoomId.value)) {
      selectedRoomId.value = rooms.value[0].roomId;
    }

    const currentRoom = rooms.value.find(r => r.roomId === selectedRoomId.value);
    tableData.value = currentRoom ? parseSeatInfo(currentRoom.seatInfo) : [];
  } else {
    selectedRoomId.value = undefined;
    tableData.value = [];
    closeSocket();
  }
}

async function loadSeats() {
  if (!selectedRoomId.value) return;
  const res = await listSeats({ roomId: selectedRoomId.value });
  seats.value = res.data || [];
  await syncMyReservedSeats();
}

async function syncMyReservedSeats() {
  const res = await getReservationList();
  const list = res.data || [];

  const idSet = myReservedSeatIds.value;
  idSet.clear();

  const currentDate = dateKey.value;
  const slot = timeSlot.value;

  list.forEach((item: any) => {
    const status = item.status;
    const seatId = item.seatId;
    if (
      seatId &&
      (status === 'PENDING' || status === 'CHECKED_IN') &&
      item.date === currentDate &&
      item.timeSlot === slot
    ) {
      idSet.add(Number(seatId));
    }
  });

  if (!tableData.value.length || !seats.value.length || !idSet.size) return;

  tableData.value = tableData.value.map((row, ri) =>
    row.map((cell, ci) => {
      const seat = seats.value.find(s => s.rowNo === ri && s.colNo === ci);
      if (!seat) return cell;
      return idSet.has(seat.id) ? 3 : cell;
    })
  );
}

async function loadActive() {
  const res = await getActiveReservationCount();
  activeCount.value = res.data || 0;
}

async function loadViolation() {
  const res = await getViolationCount();
  violationCount.value = res.data || 0;
}

function closeSocket() {
  if (reconnectTimer.value) {
    window.clearTimeout(reconnectTimer.value);
    reconnectTimer.value = undefined;
  }
  if (socket.value) {
    socket.value.onclose = null;
    socket.value.onerror = null;
    socket.value.onmessage = null;
    socket.value.close();
    socket.value = null;
  }
}

function connectSeatSocket() {
  if (!selectedRoomId.value) {
    closeSocket();
    return;
  }
  closeSocket();
  const viewerId = myUserId.value || 0;
  const url = `${wsBase}?roomId=${selectedRoomId.value}&date=${dateKey.value}&timeSlot=${timeSlot.value}&userId=${viewerId}`;
  const ws = new WebSocket(url);
  ws.onmessage = event => {
    try {
      const payload = JSON.parse(event.data);
      if (payload?.type === 'seatStatus') {
        applySeatStatus(payload);
      }
    } catch (error) {
      console.warn('Failed to parse seat websocket message', error);
    }
  };
  ws.onclose = () => {
    socket.value = null;
    if (!reconnectTimer.value) {
      reconnectTimer.value = window.setTimeout(() => {
        reconnectTimer.value = undefined;
        connectSeatSocket();
      }, 2000);
    }
  };
  ws.onerror = () => {
    ws.close();
  };
  socket.value = ws;
}

function seatByPos(rowIndex: number, colIndex: number) {
  return seats.value.find((s: any) => s.rowNo === rowIndex && s.colNo === colIndex);
}

function applySeatStatus(payload: any) {
  if (!payload || Number(payload.roomId) !== Number(selectedRoomId.value)) return;
  if (payload.date !== dateKey.value || payload.timeSlot !== timeSlot.value) return;

  const row = Number(payload.row);
  const column = Number(payload.column);
  if (Number.isNaN(row) || Number.isNaN(column) || !tableData.value[row]) return;

  const seat = seatByPos(row, column);
  if (!seat) return;

  const seatId = seat.id;
  const isMineWS =
    payload.mine === true ||
    (myUserId.value > 0 && Number(payload.userId) === myUserId.value) ||
    myReservedSeatIds.value.has(seatId);
  const isOccupied = payload.status === 'PENDING' || payload.status === 'CHECKED_IN';

  // ========= 正常 seat 状态同步 =========
  const nextValue = isOccupied ? (isMineWS ? 3 : 1) : 0;

  tableData.value = tableData.value.map((r, ri) =>
    r.map((cell, ci) => (ri === row && ci === column ? nextValue : cell))
  );

  // 被别人占用，清除本地选中
  const idx = selectedSeats.value.findIndex(s => s.id === seat.id);
  if (isOccupied && idx >= 0 && !isMineWS) {
    selectedSeats.value.splice(idx, 1);
  }

  // WS 推送自己 → 本地同步记录（双保险）
  if (isMineWS) {
    myReservedSeatIds.value.add(seatId);
  }
}

function getIcon(status: number) {
  if (status === -1) return '';
  if (status === 0) return '🪑';
  if (status === 1) return '🔒';
  if (status === 2) return '';
  if (status === 3) return '⭐';
  return '';
}

function displayIcon(rowIndex: number, colIndex: number, cell: number) {
  const seat = seatByPos(rowIndex, colIndex);

  // ① 未预约成功，但被当前用户选中（本地选中）
  if (seat && selectedSeats.value.find(s => s.id === seat.id)) {
    return '⭐'; // 选中未提交时显示 ⭐
  }

  // ② 当前用户已经预约成功（cell = 3）
  if (cell === 3) {
    return ''; // 真实预约成功后，不显示图标，只显示"➡ 我的预约"
  }

  // ③ 别人已预约（cell = 1）
  if (cell === 1) {
    return '🔒';
  }

  // ④ 空闲（cell = 0）
  if (cell === 0) {
    return '🪑';
  }

  return '';
}

function getCellStyle(status: number, rowIndex: number, colIndex: number) {
  const isSelected = selectedSeats.value.some(s => s.rowNo === rowIndex && s.colNo === colIndex);
  if (isSelected) {
    return { backgroundColor: status === 2 ? '#ffbfa7' : '#e6f4ff' };
  }
  if (status === 2) {
    return { backgroundColor: 'tan' };
  }
  return {};
}

function toggleCell(rowIndex: number, colIndex: number, cell: number) {
  const seat = seatByPos(rowIndex, colIndex);
  if (!seat) return;

  // 被你选中 → 再点取消选中
  const idx = selectedSeats.value.findIndex(s => s.id === seat.id);
  if (idx >= 0) {
    selectedSeats.value.splice(idx, 1);
    return;
  }

  // ① 这是你已经预约成功的座位 (cell = 3)
  if (cell === 3) {
    message.info('这是你已预约的座位');
    return;
  }

  // ② 别人已预约（cell = 1）
  if (cell === 1) {
    message.warning('该座位已被预约');
    return;
  }

  // ③ 停用座位
  if (seat.status !== 1) {
    message.warning('该座位已停用');
    return;
  }

  // ④ 正常可选 → 加到选中列表（未提交预约时显示 ⭐）
  selectedSeats.value.push(seat);
}

// === 这里改成"支持批量预约" ===
async function handleReserve() {
  if (!selectedSeats.value.length) {
    message.error('请先点击选择座位');
    return;
  }
  if (!canReserve.value) {
    message.error('已有活跃预约，无法再次预约');
    return;
  }

  const confirmText =
    '确认预约所选座位？需要在开始后30分钟内签到（同一时间段仅一条预约），超时自动释放并记一次违约，累计3次封禁7天。';
  Modal.confirm({
    title: '确认预约',
    content: confirmText,
    async onOk() {
      const seatsToLock = [...selectedSeats.value];
      const payloads = selectedSeats.value.map(s => ({
        seatId: s.id,
        date: dateKey.value,
        timeSlot: timeSlot.value
      }));

      // 多个座位：只有管理员/老师可以批量预约
      if (payloads.length > 1) {
        if (!isAdminUser.value) {
          message.error('批量预约仅管理员/老师可用，请减少选择的座位数量');
          return;
        }
        try {
          const res = await batchSaveReservationAdmin({ reservations: payloads });
          message.success(
            `预约完成：成功${res.data?.success ?? payloads.length}，失败信息：${res.data?.failed || '无'}`
          );
        } catch (error: any) {
          message.error(error?.response?.data?.msg || '批量预约失败，仅管理员/老师可用');
          return;
        }
      } else {
        // 单个座位：所有用户都走普通预约
        await saveReservation(payloads[0]);
        message.success('预约成功');
      }

      // 立即标记这些座位为"我的预约"，不用等待刷新/推送
      tableData.value = tableData.value.map((r, ri) =>
        r.map((cell, ci) => (seatsToLock.find(s => s.rowNo === ri && s.colNo === ci) ? 3 : cell))
      );

      seatsToLock.forEach(s => {
        if (s.id != null) {
          myReservedSeatIds.value.add(Number(s.id));
        }
      });

      selectedSeats.value = [];
      await loadActive();
      // 统一走 reloadRoomsAndSeats：先房间再座位，最后由 syncMyReservedSeats 把"我的预约"标记为 3
      await reloadRoomsAndSeats();
    }
  });
}

// 添加移动端缩放相关函数
function resetSeatZoom() {
  seatTableScale.value = 1;
}

function handleSeatTouchStart(e: TouchEvent) {
  if (e.touches.length === 2) {
    // 双指开始缩放
    isMobileZooming.value = true;

    const touch1 = e.touches[0];
    const touch2 = e.touches[1];

    mobileStartDistance.value = Math.sqrt(
      Math.pow(touch2.clientX - touch1.clientX, 2) +
      Math.pow(touch2.clientY - touch1.clientY, 2)
    );
    mobileStartScale.value = seatTableScale.value;

    e.preventDefault();
  }
}

function handleSeatTouchMove(e: TouchEvent) {
  if (isMobileZooming.value && e.touches.length === 2) {
    // 双指缩放
    const touch1 = e.touches[0];
    const touch2 = e.touches[1];

    const currentDistance = Math.sqrt(
      Math.pow(touch2.clientX - touch1.clientX, 2) +
      Math.pow(touch2.clientY - touch1.clientY, 2)
    );

    if (mobileStartDistance.value > 0) {
      const scale = (currentDistance / mobileStartDistance.value) * mobileStartScale.value;
      // 限制缩放范围在0.8到2倍之间
      seatTableScale.value = Math.max(0.8, Math.min(2, scale));
    }

    e.preventDefault();
  }
}

function handleSeatTouchEnd(e: TouchEvent) {
  isMobileZooming.value = false;
}

function handleSeatWheel(e: WheelEvent) {
  // 电脑端滚轮缩放（可选功能）
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    seatTableScale.value = Math.max(0.8, Math.min(2, seatTableScale.value + delta));
  }
}

function handleSeatDoubleClick() {
  // 双击重置缩放
  resetSeatZoom();
}

// 计算座位表格样式
const seatTableStyle = computed(() => {
  // 只在移动端应用缩放，电脑端保持不变
  const isMobile = window.innerWidth < 768;
  if (isMobile && seatTableScale.value !== 1) {
    return {
      transform: `scale(${seatTableScale.value})`,
      transformOrigin: 'center center',
      transition: isMobileZooming.value ? 'none' : 'transform 0.1s ease',
      minWidth: 'fit-content'
    };
  }
  return {};
});

onMounted(() => {
  updateDefaultTimeSlot();
  loadFloorsAndRooms();
  loadActive();
  loadViolation();
});

watch(
  [selectedRoomId, timeSlot, dateKey],
  () => {
    connectSeatSocket();
  },
  { immediate: true }
);

watch(
  () => date.value,
  () => {
    updateDefaultTimeSlot();
    reloadRoomsAndSeats();
  }
);

onBeforeUnmount(() => {
  closeSocket();
});
</script>

<template>
  <ACard
    :bordered="false"
    :body-style="{ flex: 1, overflow: 'hidden' }"
    class="flex-col-stretch sm:flex-1-hidden card-wrapper"
  >
    <div class="controls">
      <label>日期：</label>
      <ADatePicker
        v-model:value="date"
        :disabled-date="disabledDate"
        style="margin-right: 16px"
        @change="reloadRoomsAndSeats"
      />
      <label>时间段：</label>
      <ASelect v-model:value="timeSlot" style="width: 180px; margin-right: 16px" @change="reloadRoomsAndSeats">
        <ASelectOption
          v-for="item in availableTimeOptions"
          :key="item.value"
          :value="item.value"
          :disabled="item.disabled"
        >
          {{ item.label }}
        </ASelectOption>
      </ASelect>
      <label>楼层：</label>
      <ASelect
        v-model:value="floorValue"
        style="width: 120px; margin-right: 16px"
        placeholder="选择楼层"
        :options="floors.map(f => ({ label: f, value: f }))"
        @change="
          () => {
            selectedRoomId = undefined;
            reloadRoomsAndSeats();
          }
        "
      />
      <label>阅览室：</label>
      <ASelect
        v-model:value="selectedRoomId"
        style="width: 220px; margin-right: 16px"
        placeholder="选择阅览室"
        :options="roomOptions"
        @change="
          () => {
            loadSeats();
          }
        "
      />
      <AButton type="primary" :disabled="!canReserve" @click="handleReserve">预约</AButton>
      <span v-if="!canReserve" class="ml-8px text-12px text-red-500">
        <template v-if="needChangePassword">当前为默认密码，请先前往"学生中心"修改密码</template>
        <template v-else-if="needRegisterFace">人脸信息未注册，请先在"学生中心"完成人脸注册</template>
        <template v-else>已存在活跃预约，无法重复预约</template>
      </span>
      <span class="ml-12px text-12px text-gray-500">当前违约次数：{{ violationCount }}</span>
    </div>

    <div v-if="seatLoading" class="py-32px text-center text-gray-500">座位加载中...</div>

    <div v-else-if="tableData.length" class="seat-table-container">
      <!-- 移动端缩放提示（只在移动端显示） -->
      <div v-if="seatTableScale !== 1" class="mobile-zoom-hint">
        <small>缩放: {{ Math.round(seatTableScale * 100) }}%</small>
        <AButton size="small" type="link" @click="resetSeatZoom">重置</AButton>
      </div>

      <div
        class="scrollable-table"
        @touchstart="handleSeatTouchStart"
        @touchmove="handleSeatTouchMove"
        @touchend="handleSeatTouchEnd"
        @wheel="handleSeatWheel"
        @dblclick="handleSeatDoubleClick">
        <div class="table-wrapper">
          <table class="table" :style="seatTableStyle">
            <tbody>
            <tr v-for="(row, rowIndex) in tableData" :key="'row-' + rowIndex">
              <td
                v-for="(cell, colIndex) in row"
                :key="'col-' + colIndex"
                class="cell"
                :class="[{ occupied: cell !== 0 && cell !== -1 }]"
                :style="getCellStyle(cell, rowIndex, colIndex)"
                @click="toggleCell(rowIndex, colIndex, cell)"
              >
                <div class="seat-box">
                    <span class="seat-icon">
                      {{ displayIcon(rowIndex, colIndex, cell) }}
                    </span>

                  <!-- 预约成功显示文字标记 -->
                  <div v-if="cell === 3" class="my-tag">➡</div>
                </div>
              </td>
            </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div v-else class="py-32px text-center text-gray-500">暂无座位数据</div>
  </ACard>
</template>

<style scoped>
.seat-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 1.1;
}

.my-tag {
  margin-top: 2px;
  font-size: 10px;
  color: #1677ff;
  font-weight: 600;
  white-space: nowrap;
}

.controls {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}
.legend {
  display: flex;
  gap: 16px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.legend-item {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #666;
  font-size: 12px;
}
.dot {
  width: 12px;
  height: 12px;
  border-radius: 4px;
  display: inline-block;
  border: 1px solid #ddd;
}
.available {
  background: #f6ffed;
  border-color: #b7eb8f;
}
.mine {
  background: #fff7e6;
  border-color: #ffd591;
}
.disabled {
  background: #f5f5f5;
  border-color: #d9d9d9;
}
.selected {
  background: #e6f4ff;
  border-color: #91caff;
}

/* 座位表格容器 */
.seat-table-container {
  position: relative;
}

/* 移动端缩放提示 */
.mobile-zoom-hint {
  display: none;
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 10;
  background: rgba(255, 255, 255, 0.9);
  padding: 4px 8px;
  border-radius: 4px;
  font-size: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
}

.scrollable-table {
  width: 100%;
  overflow: auto;
}

.table-wrapper {
  display: flex;
  justify-content: center;
  min-height: 200px;
}

.table {
  border-collapse: collapse;
  width: auto;
  table-layout: fixed;
}

.table td {
  width: 40px;
  height: 40px;
  text-align: center;
  border: 1px solid #ccc;
  cursor: pointer;
  font-size: 18px;
}

.cell.selected {
  background-color: #e6f4ff;
}

.cell.occupied {
  background-color: #f0f0f0;
}

.table td:hover {
  background-color: #e0e0e0;
}

/* 移动端样式 */
@media (max-width: 767px) {
  .mobile-zoom-hint {
    display: flex;
  }

  .scrollable-table {
    overflow: auto;
    touch-action: pan-x pan-y;
    -webkit-overflow-scrolling: touch;
    padding: 20px 0;
  }

  .table-wrapper {
    justify-content: flex-start;
    padding: 20px;
    min-height: 300px;
  }

  .table {
    transform-origin: 0 0;
  }

  /* 确保表格在缩放时保持布局 */
  .table td {
    min-width: 40px;
    min-height: 40px;
    box-sizing: border-box;
  }
}

/* 电脑端样式 */
@media (min-width: 768px) {
  .mobile-zoom-hint {
    display: none !important;
  }

  .scrollable-table {
    overflow: auto;
  }

  .table-wrapper {
    justify-content: center;
  }

  /* 电脑端禁用缩放效果 */
  .table {
    transform: none !important;
  }
}
</style>
