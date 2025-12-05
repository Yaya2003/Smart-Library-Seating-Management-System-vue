<script lang="ts" setup>
import type { SelectProps, SelectValue } from 'ant-design-vue';
import { onActivated, onMounted, ref, watch } from 'vue';
import { onBeforeRouteUpdate, useRoute } from 'vue-router';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { Modal, Tag, message } from 'ant-design-vue';
import { getFloors, getRoomsByReservation } from '@/service/api/room';
import {
  addFromLayout,
  batchDeleteLayout,
  deleteSeat,
  exportSeatQrZip,
  getSeatDetail,
  getSeatQrLink,
  listSeats,
  refreshSeatQr,
  removeDeskFromLayout,
  removeSeatMark,
  updateSeatStatus
} from '@/service/api/seat';
import { getAuthorization } from '@/service/request/shared';
import { getServiceBaseURL } from '@/utils/service';

defineOptions({
  name: 'ManageSeat'
});

const route = useRoute();

const floorValue = ref<number>();
const roomValue = ref<string>();
const roomId = ref<number>();

const floorOptions = ref<SelectProps['options']>([]);
const roomOptions = ref<SelectProps['options']>([]);

const rows = ref<number>();
const cols = ref<number>();

const date = ref<Dayjs>(dayjs());
const time = ref<string>('上午');

// -1 空白，0 座位，1 已约，2 桌子，3 我的预约
const tableData = ref<number[][]>([]);

const seats = ref<any[]>([]);
const qrModalVisible = ref(false);
const seatDetail = ref<any>({});
const qrInfo = ref<{ link?: string; qrToken?: string; qrUpdatedAt?: string }>({});
const qrRef = ref();
const typeModalOpen = ref(false);
const pendingPos = ref<{ row: number; col: number } | null>(null);
const deskModalOpen = ref(false);
const deskPos = ref<{ row: number; col: number } | null>(null);
const missingSeatModalOpen = ref(false);
const missingSeatPos = ref<{ row: number; col: number } | null>(null);
const bulkMode = ref(false);
const selectedPositions = ref<{ rowNo: number; colNo: number }[]>([]);
const exportMode = ref(false);
const exportPositions = ref<{ rowNo: number; colNo: number }[]>([]);
const isHttpProxy = import.meta.env.DEV && import.meta.env.VITE_HTTP_PROXY === 'Y';
const { baseURL: serviceBaseURL } = getServiceBaseURL(import.meta.env, isHttpProxy);

function exitExportMode() {
  exportMode.value = false;
  exportPositions.value = [];
}

function toggleBulkMode() {
  bulkMode.value = !bulkMode.value;
  selectedPositions.value = [];
}

function parseSeatInfo(seatInfo: any): number[][] {
  try {
    return typeof seatInfo === 'string' ? JSON.parse(seatInfo) : seatInfo || [];
  } catch (error) {
    return [];
  }
}

async function loadFloors() {
  const res = await getFloors();
  const data = res.data || [];
  floorOptions.value = data.map((f: number) => ({ label: f, value: f }));
  if (!data.length) return;
  if (!floorValue.value) floorValue.value = data[0];
}

async function loadRooms() {
  if (floorValue.value == null) return;
  const roomsRes = await getRoomsByReservation({
    floor: floorValue.value,
    date: date.value?.format('YYYY-MM-DD'),
    time: time.value
  });
  const list = roomsRes.data || [];
  roomOptions.value = [];
  let firstSet = false;
  list.forEach((room: any) => {
    roomOptions.value?.push({ label: room.roomName, value: room.roomName, disabled: room.state === '2' });
    if (!firstSet && room.state !== '2') {
      roomId.value = room.roomId;
      roomValue.value = room.roomName;
      rows.value = room.row;
      cols.value = room.column;
      tableData.value = parseSeatInfo(room.seatInfo);
      firstSet = true;
    }
  });
  if (firstSet) {
    await loadSeatsForRoom();
  } else {
    tableData.value = [];
  }
}

async function loadSeatsForRoom() {
  if (!roomId.value) return;
  const res = await listSeats({ roomId: roomId.value });
  seats.value = res.data || [];
}

async function refreshCurrentRoom() {
  if (roomValue.value) {
    await handleChangeRoom();
    return;
  }
  await loadFloors();
  await loadRooms();
}

const handleChangeFloor = async (value: SelectValue) => {
  floorValue.value = value as number;
  roomValue.value = undefined;
  await loadRooms();
};

const handleChangeRoom = async () => {
  const roomsRes = await getRoomsByReservation({
    floor: floorValue.value,
    date: date.value?.format('YYYY-MM-DD'),
    time: time.value
  });
  const list = roomsRes.data || [];
  list.forEach((room: any) => {
    if (room.roomName === roomValue.value) {
      roomId.value = room.roomId;
      rows.value = room.row;
      cols.value = room.column;
      tableData.value = parseSeatInfo(room.seatInfo);
    }
  });
  await loadSeatsForRoom();
};

const handleChangeTime = handleChangeRoom;
const handleChangeDate = handleChangeRoom;

function getIcon(status: number) {
  if (status === -1) return '';
  if (status === 0) return '🪑'; // 座位
  if (status === 1) return '🔒'; // 已约
  if (status === 2) return ''; // 桌子
  if (status === 3) return '✅'; // 我的预约
  return '';
}

function displayIcon(rowIndex: number, colIndex: number, cell: number) {
  const seat = seatByPos(rowIndex, colIndex);
  return seat ? (seat.status === 1 ? '🪑' : '🔒') : getIcon(cell);
}

function isSelected(rowIndex: number, colIndex: number) {
  return selectedPositions.value.some(p => p.rowNo === rowIndex && p.colNo === colIndex);
}

function getCellStyle(status: number, rowIndex?: number, colIndex?: number) {
  const bulkSelected = rowIndex != null && colIndex != null && isSelected(rowIndex, colIndex);
  const exportSelected =
    rowIndex != null &&
    colIndex != null &&
    exportPositions.value.some(p => p.rowNo === rowIndex && p.colNo === colIndex);

  if (bulkSelected) {
    return { backgroundColor: status === 2 ? '#ffbfa7' : '#ffe6e6' };
  }
  if (exportSelected) {
    return { backgroundColor: status === 2 ? '#d7f0ff' : '#e8f4ff' };
  }
  if (status === 2) {
    return { backgroundColor: 'tan' };
  }
  return {};
}

function seatByPos(rowIndex: number, colIndex: number) {
  return seats.value.find((s: any) => s.rowNo === rowIndex && s.colNo === colIndex);
}

async function showSeatDetail(seatId: number) {
  const detail = await getSeatDetail(seatId);
  seatDetail.value = detail.data || {};
  const qr = await getSeatQrLink(seatId, `${window.location.origin}/seat-reservation`);
  qrInfo.value = {
    link: qr.data?.link,
    qrToken: qr.data?.qrToken,
    qrUpdatedAt: qr.data?.qrUpdatedAt
  };
  qrModalVisible.value = true;
}

async function regenerateSeatQr() {
  const id = seatDetail.value?.id;
  if (!id) return;
  const res = await refreshSeatQr(id);
  qrInfo.value = {
    link: res.data?.link,
    qrToken: res.data?.qrToken,
    qrUpdatedAt: res.data?.qrUpdatedAt
  };
  message.success('二维码已重新生成');
}

async function toggleSeatStatus() {
  const id = seatDetail.value?.id;
  if (!id) return;
  const current = seatDetail.value?.status === 1 ? 1 : 0;
  const target = current === 1 ? 0 : 1;
  await updateSeatStatus(id, target);
  seatDetail.value.status = target;
  message.success(target === 1 ? '已启用' : '已停用');
  await handleChangeRoom();
}

async function addSeatAt(row: number, col: number, cell?: number) {
  if (!roomId.value) return;
  if (cell === 2) {
    message.warning('该位置为桌子，无法新增座位');
    return;
  }
  await addFromLayout({
    roomId: roomId.value,
    rowNo: row,
    colNo: col,
    type: 'seat',
    name: `R${row}C${col}`
  });
  message.success('已新增座位并生成二维码');
  await handleChangeRoom();
}

async function addDeskAt(row: number, col: number, cell?: number) {
  if (!roomId.value) return;
  if (cell === 2 || cell === 0 || cell === 1 || seatByPos(row, col)) {
    message.warning('该位置已有座位或桌子，无法新增桌子');
    return;
  }
  await addFromLayout({
    roomId: roomId.value,
    rowNo: row,
    colNo: col,
    type: 'desk'
  });
  message.success('已新增桌子');
  await handleChangeRoom();
}

function toggleSeat(rowIndex: number, colIndex: number, cell: number) {
  // 批量删除优先
  if (bulkMode.value) {
    const idx = selectedPositions.value.findIndex(p => p.rowNo === rowIndex && p.colNo === colIndex);
    if (idx >= 0) {
      selectedPositions.value.splice(idx, 1);
    } else {
      selectedPositions.value.push({ rowNo: rowIndex, colNo: colIndex });
    }
    return;
  }
  // 导出选择模式
  if (exportMode.value) {
    const idx = exportPositions.value.findIndex(p => p.rowNo === rowIndex && p.colNo === colIndex);
    if (idx >= 0) {
      exportPositions.value.splice(idx, 1);
    } else {
      exportPositions.value.push({ rowNo: rowIndex, colNo: colIndex });
    }
    return;
  }
  const seat = seatByPos(rowIndex, colIndex);
  if (seat) {
    showSeatDetail(seat.id);
    return;
  }
  if (cell === 2) {
    deskPos.value = { row: rowIndex, col: colIndex };
    deskModalOpen.value = true;
    return;
  }
  if (cell === 0 || cell === 1) {
    missingSeatPos.value = { row: rowIndex, col: colIndex };
    missingSeatModalOpen.value = true;
    return;
  }
  pendingPos.value = { row: rowIndex, col: colIndex };
  typeModalOpen.value = true;
}

function seatStatus(seat: any) {
  return seat?.status === 1 ? { color: 'success', text: '启用' } : { color: 'default', text: '停用' };
}

function confirmDeleteSeat() {
  const id = seatDetail.value?.id;
  if (!id) return;
  Modal.confirm({
    title: '确认删除该座位？',
    content: '删除后该位置将变为空白，且需确保无未完成预约。',
    okText: '删除',
    okType: 'danger',
    async onOk() {
      await deleteSeat(id);
      message.success('删除成功');
      qrModalVisible.value = false;
      await handleChangeRoom();
    }
  });
}

function confirmDeleteDesk() {
  if (!roomId.value || !deskPos.value) return;
  const { row, col } = deskPos.value;
  Modal.confirm({
    title: '确认删除该桌子？',
    content: `行列位置：${row} / ${col}`,
    okText: '删除',
    okType: 'danger',
    async onOk() {
      await removeDeskFromLayout({ roomId: roomId.value!, rowNo: row, colNo: col });
      message.success('桌子已删除');
      deskModalOpen.value = false;
      await handleChangeRoom();
    }
  });
}

async function regenerateSeatAt(row: number, col: number) {
  if (!roomId.value) return;
  await addFromLayout({
    roomId: roomId.value,
    rowNo: row,
    colNo: col,
    type: 'seat',
    name: `R${row}C${col}`
  });
  message.success('已生成座位并创建二维码');
  missingSeatModalOpen.value = false;
  await handleChangeRoom();
}

function confirmRemoveSeatMark() {
  if (!roomId.value || !missingSeatPos.value) return;
  const { row, col } = missingSeatPos.value;
  Modal.confirm({
    title: '删除该座位标记？',
    content: `行列位置：${row} / ${col}`,
    okText: '删除',
    okType: 'danger',
    async onOk() {
      await removeSeatMark({ roomId: roomId.value!, rowNo: row, colNo: col });
      message.success('座位标记已删除');
      missingSeatModalOpen.value = false;
      await handleChangeRoom();
    }
  });
}

async function handleBatchDelete() {
  if (!roomId.value) {
    message.warning('请先选择房间');
    return;
  }
  if (!selectedPositions.value.length) {
    message.warning('请先选择要删除的位置');
    return;
  }
  Modal.confirm({
    title: '确认批量删除？',
    content: `共 ${selectedPositions.value.length} 个位置将被删除为留空`,
    okText: '删除',
    okType: 'danger',
    async onOk() {
      await batchDeleteLayout({ roomId: roomId.value!, positions: selectedPositions.value });
      message.success('批量删除完成');
      selectedPositions.value = [];
      bulkMode.value = false;
      await handleChangeRoom();
    }
  });
}

async function handleExportQrZip() {
  if (!roomId.value) {
    message.warning('请先选择房间');
    return;
  }
  // 独立的导出选择模式
  if (!exportMode.value) {
    exportMode.value = true;
    exportPositions.value = [];
    message.info('已进入导出选择模式，点击座位选择需要导出的二维码，再次点击“导出所选二维码”执行导出');
    return;
  }
  if (!exportPositions.value.length) {
    message.warning('请选择要导出的座位');
    return;
  }
  const auth = getAuthorization();
  const resp = await fetch(`${serviceBaseURL}/room/seat/exportQrZip`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(auth ? { Authorization: auth } : {})
    },
    body: JSON.stringify({
      roomId: roomId.value,
      baseUrl: `${window.location.origin}/seat-reservation`,
      positions: exportPositions.value
    })
  });
  if (!resp.ok) {
    const text = await resp.text();
    message.error(`导出失败：${text || resp.status}`);
    return;
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `seat-qr-room-${roomId.value}.zip`;
  a.click();
  URL.revokeObjectURL(url);
  message.success('二维码压缩包已导出');
  exportMode.value = false;
  exportPositions.value = [];
}
onMounted(async () => {
  await loadFloors();
  await loadRooms();
});

onActivated(async () => {
  await refreshCurrentRoom();
});

onBeforeRouteUpdate(async (_to, _from, next) => {
  try {
    await refreshCurrentRoom();
  } catch (error) {
    console.error('refreshCurrentRoom failed', error);
    message.error('座位数据刷新失败');
  } finally {
    next();
  }
});

// 添加路由监听器，当路由参数变化时刷新数据
watch(
  () => route.fullPath,
  async () => {
    await refreshCurrentRoom();
  }
);
</script>

<template>
  <div class="manage-seat-page">
    <ACard
      :bordered="false"
      :body-style="{ flex: 1, overflow: 'hidden' }"
      class="flex-col-stretch sm:flex-1-hidden card-wrapper"
    >
      <div class="table-container">
        <div class="controls">
          <AButton type="primary" ghost size="small" style="margin-right: 12px" @click="toggleBulkMode">
            {{ bulkMode ? '退出批量删除' : '批量删除' }}
          </AButton>
          <AButton
            danger
            size="small"
            style="margin-right: 20px"
            :disabled="!bulkMode || !selectedPositions.length"
            @click="handleBatchDelete"
          >
            删除选中 ({{ selectedPositions.length }})
          </AButton>
          <AButton size="small" style="margin-right: 8px" type="dashed" @click="handleExportQrZip">
            {{ exportMode ? '导出所选二维码' : '批量导出二维码'
            }}{{ exportPositions.length ? ` (${exportPositions.length})` : '' }}
          </AButton>
          <AButton
            size="small"
            type="default"
            style="margin-right: 20px"
            :disabled="!exportMode"
            @click="exitExportMode"
          >
            退出导出
          </AButton>
          <!--
 <label>日期：</label>
      <ADatePicker v-model:value="date" size="small" style="width: auto; margin-right: 40px" @change="handleChangeTime" />
        <label>时间：</label>
        <ASelect v-model:value="time" size="small" style="width: auto; margin-right: 40px" @change="handleChangeDate">
          <ASelectOption value="上午">上午</ASelectOption>
          <ASelectOption value="下午">下午</ASelectOption>
          <ASelectOption value="晚上">晚上</ASelectOption>
        </ASelect> 
-->
          <label>楼层：</label>
          <ASelect
            v-model:value="floorValue"
            style="width: 64px; margin-right: 40px"
            size="small"
            :options="floorOptions"
            @change="handleChangeFloor"
          />
          <label>阅览室：</label>
          <ASelect
            v-model:value="roomValue"
            size="small"
            style="width: 144px; margin-right: 40px"
            :options="roomOptions"
            @change="handleChangeRoom"
          />

          <label for="rows">行数：</label>
          <AInputNumber
            id="rows"
            v-model:value="rows"
            min="1"
            max="500"
            :disabled="true"
            style="width: 60px; margin-right: 40px"
            size="small"
          />
          <label for="cols">列数：</label>
          <AInputNumber
            id="cols"
            v-model:value="cols"
            min="1"
            :disabled="true"
            max="500"
            style="width: 60px"
            size="small"
          />
        </div>

        <div class="scrollable-table">
          <table class="table">
            <tbody>
              <tr v-for="(row, rowIndex) in tableData" :key="'row-' + rowIndex">
                <td
                  v-for="(cell, colIndex) in row"
                  :key="'col-' + colIndex"
                  class="cell"
                  :class="[{ occupied: cell !== 0 && cell !== -1, selected: isSelected(rowIndex, colIndex) }]"
                  :style="getCellStyle(cell, rowIndex, colIndex)"
                  @click="toggleSeat(rowIndex, colIndex, cell)"
                >
                  <span>{{ displayIcon(rowIndex, colIndex, cell) }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </ACard>
    <AModal v-model:open="qrModalVisible" title="座位详情" :footer="null" width="420px" destroy-on-close>
      <div class="detail-block">
        <div>
          <strong>座位：</strong>
          {{ seatDetail.name }}
        </div>
        <div>
          <strong>房间：</strong>
          {{ seatDetail.roomId }}
        </div>
        <div>
          <strong>行列：</strong>
          {{ seatDetail.rowNo }} / {{ seatDetail.colNo }}
        </div>
        <div class="flex items-center gap-8px">
          <strong>状态：</strong>
          <Tag :color="seatStatus(seatDetail).color">{{ seatStatus(seatDetail).text }}</Tag>
          <AButton size="small" @click="toggleSeatStatus">
            {{ seatDetail.status === 1 ? '停用' : '启用' }}
          </AButton>
        </div>
        <div>
          <strong>二维码token：</strong>
          <span class="text-gray-500">{{ qrInfo.qrToken }}</span>
        </div>
        <div>
          <strong>更新时间：</strong>
          {{ qrInfo.qrUpdatedAt ? dayjs(qrInfo.qrUpdatedAt).format('YYYY-MM-DD HH:mm') : '-' }}
        </div>
      </div>
      <div class="mt-12px flex-col items-center justify-center text-center">
        <AQrcode v-if="qrInfo.link" ref="qrRef" :value="qrInfo.link" size="220" />
        <div class="mt-8px break-all text-12px text-gray-500">链接：{{ qrInfo.link }}</div>
        <div class="mt-12px flex justify-center gap-8px">
          <AButton
            size="small"
            @click="() => navigator.clipboard.writeText(qrInfo.qrToken || '') && message.success('token已复制')"
          >
            复制 token
          </AButton>
          <AButton
            size="small"
            @click="() => navigator.clipboard.writeText(qrInfo.link || '') && message.success('链接已复制')"
          >
            复制链接
          </AButton>
          <AButton size="small" type="primary" @click="regenerateSeatQr">重新生成二维码</AButton>
        </div>
        <div class="mt-16px flex justify-end gap-8px">
          <AButton danger type="primary" @click="confirmDeleteSeat">删除座位</AButton>
        </div>
      </div>
    </AModal>

    <AModal v-model:open="deskModalOpen" title="桌子信息" :footer="null" width="320px" destroy-on-close>
      <p>当前位置为桌子，行列：{{ deskPos?.row ?? '-' }} / {{ deskPos?.col ?? '-' }}</p>
      <div class="mt-16px flex justify-end gap-8px">
        <AButton danger type="primary" @click="confirmDeleteDesk">删除桌子</AButton>
      </div>
    </AModal>
    <AModal v-model:open="missingSeatModalOpen" title="座位缺失" :footer="null" width="360px" destroy-on-close>
      <p>
        该位置标记为座位但未生成二维码或记录缺失。行列：{{ missingSeatPos?.row ?? '-' }} /
        {{ missingSeatPos?.col ?? '-' }}
      </p>
      <div class="mt-16px flex justify-end gap-8px">
        <AButton
          @click="
            () => {
              const r = missingSeatPos?.row;
              const c = missingSeatPos?.col;
              if (r != null && c != null) regenerateSeatAt(r, c);
            }
          "
        >
          生成座位
        </AButton>
        <AButton danger type="primary" @click="confirmRemoveSeatMark">删除座位</AButton>
      </div>
    </AModal>
    <AModal
      v-model:open="typeModalOpen"
      title="选择新增类型"
      :closable="true"
      destroy-on-close
      :footer="null"
      @cancel="typeModalOpen = false"
    >
      <p>当前位置无座位记录，新增座位将自动生成二维码</p>
      <div class="mt-16px flex justify-end gap-12px">
        <AButton
          @click="
            () => {
              if (pendingPos) {
                const cell = tableData[pendingPos.row]?.[pendingPos.col];
                addDeskAt(pendingPos.row, pendingPos.col, cell);
              }
              typeModalOpen = false;
            }
          "
        >
          新增桌子
        </AButton>
        <AButton
          type="primary"
          @click="
            () => {
              if (pendingPos) {
                const cell = tableData[pendingPos.row]?.[pendingPos.col];
                addSeatAt(pendingPos.row, pendingPos.col, cell);
              }
              typeModalOpen = false;
            }
          "
        >
          新增座位
        </AButton>
      </div>
    </AModal>
  </div>
</template>

<style scoped>
html,
body,
#app {
  height: 100%;
  margin: 0;
  padding: 0;
}

.table-container {
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  align-items: center;
  height: 100%;
}

.controls {
  margin: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
}

.scrollable-table {
  width: 100%;
  height: calc(100vh - 120px);
  overflow: auto;
  margin-top: 20px;
}

.table {
  border-collapse: collapse;
  width: 100%;
  table-layout: fixed;
}

td {
  width: 40px;
  height: 40px;
  text-align: center;
  border: 1px solid #ccc;
  cursor: pointer;
  font-size: 18px;
}

.cell {
  font-size: 20px;
}

.cell.selected {
  background-color: #ffe6e6;
}

.cell.occupied {
  background-color: #f0f0f0;
}

td:hover {
  background-color: #e0e0e0;
}

label {
  font-weight: bold;
}

.detail-block > div {
  margin-bottom: 6px;
}
</style>
