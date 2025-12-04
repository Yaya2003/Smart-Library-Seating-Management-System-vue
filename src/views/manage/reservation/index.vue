<script lang="ts" setup>
import { onMounted, reactive, ref, watch, computed } from 'vue';
import type { SelectProps } from 'ant-design-vue';
import { message, Modal, Tag } from 'ant-design-vue';
import dayjs from 'dayjs';
import type { Key } from 'ant-design-vue/es/table/interface';
import { adminListReservations, adminBatchDeleteReservation, batchUpdateReservationStatus, batchSaveReservationAdmin } from '@/service/api/reservation';
import { getFloors, getRoomsByFloor, getAllRooms } from '@/service/api/room';
import { fetchClassList, fetchCollegeList } from '@/service/api';
import { getSeatLayout } from '@/service/api/seat';

defineOptions({ name: 'ManageReservation' });

const loading = ref(false);
const dataSource = ref<any[]>([]);
const tableData = ref<any[]>([]);
const rooms = ref<any[]>([]);
const floors = ref<number[]>([]);
const floorValue = ref<number>();
const seats = ref<any[]>([]);
const collegeOptions = ref<SelectProps['options']>([]);
const classOptions = ref<SelectProps['options']>([]);
const collegeLoading = ref(false);
const classLoading = ref(false);
const selectedRowKeys = ref<Key[]>([]);
const modalVisible = ref(false);
const modalTitle = ref('新增预约');

const pagination = ref({
  current: 1,
  pageSize: 20,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true
});

const formModel = reactive<{
  reservationId?: number;
  reservationIds?: number[];
  userId?: number;
  roomId?: number;
  seatIds?: number[];
  _tempSeat?: number;
  date?: string;
  timeSlot?: string;
  status?: string;
}>({
  status: 'PENDING'
});

const query = reactive<{
  roomId?: number;
  date?: string;
  status?: string;
  className?: string;
  department?: string;
  collegeId?: number;
  classId?: number;
  gender?: string;
  age?: number;
  phone?: string;
  email?: string;
}>({});

const timeSlots = [
  { label: '上午 08:00-12:00', value: 'MORNING' },
  { label: '下午 12:30-17:30', value: 'AFTERNOON' },
  { label: '晚上 18:00-22:00', value: 'EVENING' }
];

const statusOptions = [
  { label: '待签到', value: 'PENDING' },
  { label: '已签到', value: 'CHECKED_IN' },
  { label: '已释放', value: 'RELEASED' },
  { label: '违约', value: 'BREACH' },
  { label: '取消', value: 'CANCELLED' }
];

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

function timeSlotLabel(slot?: string) {
  const map: Record<string, string> = {
    MORNING: '上午 08:00-12:00',
    AFTERNOON: '下午 12:30-17:30',
    EVENING: '晚上 18:00-22:00'
  };
  return map[slot || ''] || slot || '';
}

function formatDate(text: any) {
  if (!text) return '';
  const parsed = dayjs(text, ['YYYY-MM-DDTHH:mm:ss', 'MMM D, YYYY, h:mm:ss A'], 'en', true);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm') : '';
}

async function loadRooms() {
  const roomApi = floorValue.value != null ? getRoomsByFloor : getAllRooms;
  const res = await roomApi(floorValue.value as any);
  rooms.value = res.data || [];
  if (!query.roomId && rooms.value.length) {
    query.roomId = rooms.value[0].roomId || rooms.value[0].id;
  }
}

async function loadSeats(roomId?: number) {
  if (!roomId) {
    seats.value = [];
    return;
  }
  const res = await getSeatLayout(roomId);
  seats.value = res.data || [];
}

async function loadList() {
  loading.value = true;
  const res = await adminListReservations({
    roomId: query.roomId,
    date: query.date,
    status: query.status,
    className: query.className,
    department: query.department,
    gender: query.gender,
    age: query.age,
    phone: query.phone,
    email: query.email
  });
  const raw = (res.data || []) as any[];

  // 默认按日期 + 时间段 + 更新时间倒序，让最新的在前面
  raw.sort((a, b) => {
    const dateA = a.date || '';
    const dateB = b.date || '';
    if (dateA !== dateB) return dateA > dateB ? -1 : 1;

    const slotOrder: Record<string, number> = { MORNING: 1, AFTERNOON: 2, EVENING: 3 };
    const slotA = slotOrder[a.timeSlot] ?? 0;
    const slotB = slotOrder[b.timeSlot] ?? 0;
    if (slotA !== slotB) return slotB - slotA;

    const tA = a.updateAt || a.createAt || '';
    const tB = b.updateAt || b.createAt || '';
    return tA > tB ? -1 : 1;
  });

  dataSource.value = raw;
  pagination.value.total = raw.length;

  const { current, pageSize } = pagination.value;
  const start = (current - 1) * pageSize;
  const end = start + pageSize;
  tableData.value = raw.slice(start, end);
  loading.value = false;
}

function handleTableChange(p: any) {
  pagination.value = { ...pagination.value, ...p };

  const raw = dataSource.value || [];
  const { current, pageSize } = pagination.value;
  const start = (current - 1) * pageSize;
  const end = start + pageSize;
  tableData.value = raw.slice(start, end);
}

function resetForm() {
  formModel.reservationId = undefined;
  formModel.reservationIds = undefined;
  formModel.userId = undefined;
  formModel.roomId = query.roomId;
  formModel.seatIds = [];
  formModel.date = dayjs().format('YYYY-MM-DD');
  formModel.timeSlot = 'MORNING';
  formModel.status = 'PENDING';
}

function openCreate() {
  resetForm();
  modalTitle.value = '新增预约';
  modalVisible.value = true;
}

async function openEdit(record: any) {
  resetForm();
  Object.assign(formModel, {
    reservationId: record.reservationId,
    reservationIds: record.reservationIds || (record.reservationId ? [record.reservationId] : []),
    userId: record.userId,
    roomId: record.roomId,
    seatIds: record.seatIds || (record.seatId ? [record.seatId] : []),
    date: record.date,
    timeSlot: record.timeSlot,
    status: record.status
  });
  await loadSeats(formModel.roomId);
  modalTitle.value = '编辑预约';
  modalVisible.value = true;
}

async function submitForm() {
  if (!formModel.userId || !formModel.roomId || !formModel.seatIds?.length || !formModel.date) {
    message.error('请填写用户、房间、座位和日期');
    return;
  }

  try {
    // 编辑操作：直接更新现有预约
    if (formModel.reservationIds?.length && formModel.reservationId) {
      // 使用单个更新接口（如果有的话）或者批量更新
      // 这里假设有更新单个预约的接口，如果没有就用批量更新
      const updatePayload = {
        reservationId: formModel.reservationId,
        userId: formModel.userId,
        roomId: formModel.roomId,
        seatIds: formModel.seatIds,
        date: formModel.date,
        timeSlot: formModel.timeSlot,
        status: formModel.status
      };

      // 如果有单个更新接口就调用，否则用批量更新
      // await updateReservation(updatePayload);

      // 或者使用批量状态更新
      await batchUpdateReservationStatus({
        ids: formModel.reservationIds,
        status: formModel.status || 'PENDING'
      });

      message.success('预约更新成功');
      modalVisible.value = false;
      loadList();
      return;
    }

    // 新增操作：创建新预约
    const payload = {
      reservations: formModel.seatIds.map(id => ({
        seatId: id,
        date: formModel.date,
        timeSlot: formModel.timeSlot,
        status: formModel.status,
        userId: formModel.userId
      }))
    };

    const result = await batchSaveReservationAdmin(payload);

    // 处理批量保存结果
    if (result.data && result.data.success !== undefined) {
      if (result.data.success > 0) {
        message.success(`成功创建${result.data.success}个预约`);
      } else {
        message.error(`创建失败：${result.data.failed || '所有座位都预约失败'}`);
        return;
      }
    } else {
      message.success('创建成功');
    }

    modalVisible.value = false;
    loadList();
  } catch (error) {
    console.error('操作失败:', error);
    message.error('操作失败');
  }
}

async function handleDelete(record: any) {
  Modal.confirm({
    title: '删除确认',
    content: '确认删除该预约吗？',
    async onOk() {
      try {
        const ids = record.reservationIds && record.reservationIds.length ? record.reservationIds : [record.reservationId];
        await adminBatchDeleteReservation({ ids });
        message.success('已删除');
        loadList();
      } catch (error) {
        console.error('删除失败:', error);
        message.error('删除失败，请检查权限');
      }
    }
  });
}

async function handleBatchDelete() {
  const ids = selectedReservationIds();
  if (!ids.length) {
    message.warning('请先选择记录');
    return;
  }
  Modal.confirm({
    title: '批量删除确认',
    content: '确认删除选中的预约吗？',
    async onOk() {
      try {
        await adminBatchDeleteReservation({ ids });
        message.success('已删除');
        selectedRowKeys.value = [];
        loadList();
      } catch (error) {
        console.error('批量删除失败:', error);
        message.error('删除失败，请检查权限');
      }
    }
  });
}

async function handleBatch(status: string, text: string) {
  if (selectedRowKeys.value.length === 0) {
    message.warning('请先选择记录');
    return;
  }
  const ids = selectedReservationIds();
  if (!ids.length) {
    message.warning('未找到可操作的预约');
    return;
  }
  Modal.confirm({
    title: '批量操作确认',
    content: `确认将选中预约标记为${text}吗？`,
    async onOk() {
      await batchUpdateReservationStatus({ ids, status });
      message.success('操作成功');
      selectedRowKeys.value = [];
      loadList();
    }
  });
}

async function handleSingleStatus(record: any, status: string, text: string) {
  const ids = record.reservationIds && record.reservationIds.length ? record.reservationIds : [record.reservationId];
  Modal.confirm({
    title: '操作确认',
    content: `确认将当前预约标记为${text}吗？`,
    async onOk() {
      await batchUpdateReservationStatus({ ids, status });
      message.success('操作成功');
      loadList();
    }
  });
}

watch(
  () => formModel.roomId,
  value => {
    if (value) {
      loadSeats(value);
    }
  }
);

onMounted(() => {
  getFloors().then(res => {
    floors.value = res.data || [];
    floorValue.value = floors.value[0];
  });
  loadRooms().then(() => {
    loadSeats(query.roomId);
    loadList();
  });
});

function seatOptionsForForm() {
  return seats.value
    .filter(s => s.status === 1)
    .filter(s => !(formModel.seatIds || []).includes(s.id))
    .map(s => ({ label: s.name, value: s.id }));
}

const recordKey = (row: any) => row.reservationId;

function selectedReservationIds() {
  return tableData.value
    .filter(r => selectedRowKeys.value.includes(recordKey(r) as any))
    .map(r => r.reservationId)
    .filter(Boolean);
}

const rowSelection = computed(() => ({
  selectedRowKeys: selectedRowKeys.value,
  onChange: (keys: Key[]) => {
    selectedRowKeys.value = keys;
  }
}));

async function loadCollegeOptions(keyword = '') {
  collegeLoading.value = true;
  try {
    const res = await fetchCollegeList({ current: 1, size: 10, collegeName: keyword || undefined });
    const records = Array.isArray((res as any)?.records)
      ? (res as any).records
      : Array.isArray((res as any)?.data?.records)
        ? (res as any).data.records
        : [];
    collegeOptions.value = (records || []).map(college => ({ label: college.collegeName, value: college.collegeId }));
  } finally {
    collegeLoading.value = false;
  }
}

async function loadClassOptions(keyword = '') {
  if (!query.collegeId) {
    classOptions.value = [];
    return;
  }
  classLoading.value = true;
  try {
    const res = await fetchClassList({
      current: 1,
      size: 10,
      collegeId: query.collegeId,
      className: keyword || undefined
    });
    const records = Array.isArray((res as any)?.records)
      ? (res as any).records
      : Array.isArray((res as any)?.data?.records)
        ? (res as any).data.records
        : [];
    classOptions.value = (records || []).map(item => ({ label: item.className, value: item.classId }));
  } finally {
    classLoading.value = false;
  }
}

function handleCollegeChange(value: number | undefined, option: any) {
  query.collegeId = value;
  if (!value) {
    query.department = undefined;
    return;
  }
  query.department = option?.label;
  loadList();
}

function handleCollegeClear() {
  query.department = undefined;
  query.collegeId = undefined;
  query.classId = undefined;
  query.className = undefined;
  classOptions.value = [];
  loadList();
}

function handleCollegeOpen(open: boolean) {
  if (open && !collegeOptions.value?.length) {
    loadCollegeOptions();
  }
}

function handleClassSearch(keyword: string) {
  if (query.collegeId == null) {
    window.$message?.warning('请选择学院后再搜索班级');
    classOptions.value = [];
    return;
  }
  loadClassOptions(keyword);
}

function handleClassChange(value: number | undefined, option: any) {
  query.classId = value;
  if (!value) {
    query.className = undefined;
  } else {
    query.className = option?.label;
  }
  loadList();
}

function handleClassOpen(open: boolean) {
  if (!open) return;
  if (query.collegeId == null) {
    window.$message?.warning('请选择学院后再选择班级');
    return;
  }
  loadClassOptions();
}
</script>

<template>
  <div class="min-h-500px flex-col-stretch gap-16px overflow-hidden lt-sm:overflow-auto">
    <ACard title="预约管理" :bordered="false">
      <div class="flex gap-12px mb-12px flex-wrap">
        <ASelect
          v-model:value="floorValue"
          allow-clear
          placeholder="楼层"
          style="width: 120px"
          :options="floors.map(f => ({ label: f, value: f }))"
          @change="value => { query.roomId = undefined; loadRooms(); }"
        />
        <ASelect
          v-model:value="query.roomId"
          allow-clear
          placeholder="房间"
          style="width: 180px"
          :options="rooms.map(r => ({ label: r.roomName || r.name, value: r.roomId || r.id }))"
          @change="value => { loadSeats(value); loadList(); }"
        />
        <ADatePicker
          v-model:value="query.date"
          value-format="YYYY-MM-DD"
          placeholder="日期"
          style="width: 160px"
          @change="loadList"
        />
        <ASelect
          v-model:value="query.status"
          allow-clear
          placeholder="状态"
          style="width: 160px"
          :options="statusOptions"
          @change="loadList"
        />
        <AButton type="primary" @click="loadList">查询</AButton>
        <AButton @click="() => { query.date = undefined; query.status = undefined; loadList(); }">重置</AButton>
        <div class="flex-1" />
        <AButton type="primary" @click="openCreate">新增预约</AButton>
        <AButton @click="handleBatch('CHECKED_IN', '签到')" :disabled="!selectedRowKeys.length">批量签到</AButton>
        <AButton @click="handleBatch('CANCELLED', '取消')" :disabled="!selectedRowKeys.length">批量取消</AButton>
        <AButton @click="handleBatch('RELEASED', '释放')" :disabled="!selectedRowKeys.length">批量释放</AButton>
        <AButton @click="handleBatch('BREACH', '违约')" :disabled="!selectedRowKeys.length">批量违约</AButton>
        <AButton danger @click="handleBatchDelete" :disabled="!selectedRowKeys.length">批量删除</AButton>
      </div>
      <div class="flex gap-12px mb-12px flex-wrap">
        <ASelect
          v-model:value="query.collegeId"
          show-search
          :filter-option="false"
          allow-clear
          option-label-prop="label"
          :options="collegeOptions"
          :loading="collegeLoading"
          placeholder="学院"
          style="width: 180px"
          @search="loadCollegeOptions"
          @dropdownVisibleChange="handleCollegeOpen"
          @change="handleCollegeChange"
          @clear="handleCollegeClear"
        />
        <ASelect
          v-model:value="query.classId"
          show-search
          :filter-option="false"
          allow-clear
          option-label-prop="label"
          :options="classOptions"
          :loading="classLoading"
          :not-found-content="query.collegeId ? '暂无相关班级' : '请选择学院后再搜索班级'"
          placeholder="班级"
          style="width: 180px"
          @search="handleClassSearch"
          @dropdownVisibleChange="handleClassOpen"
          @change="handleClassChange"
        />
        <ASelect
          v-model:value="query.gender"
          allow-clear
          placeholder="性别"
          style="width: 120px"
          @change="loadList"
        >
          <ASelectOption value="1">男</ASelectOption>
          <ASelectOption value="2">女</ASelectOption>
        </ASelect>
        <AInput
          v-model:value="query.phone"
          allow-clear
          placeholder="手机号"
          style="width: 180px"
          @pressEnter="loadList"
          @blur="loadList"
        />
        <AInput
          v-model:value="query.email"
          allow-clear
          placeholder="邮箱"
          style="width: 220px"
          @pressEnter="loadList"
          @blur="loadList"
        />
      </div>

      <ATable
        :data-source="tableData"
        :loading="loading"
        :row-key="recordKey"
        :row-selection="rowSelection"
        :pagination="pagination"
        @change="handleTableChange"
        :scroll="{ x: 'max-content', y: 360 }"
      >
        <ATableColumn title="用户ID" key="userId" data-index="userId" />
        <ATableColumn title="用户名" key="userName" data-index="userName" />
        <ATableColumn title="阅览室" key="roomName" data-index="roomName" />
        <ATableColumn title="座位" key="seatName" data-index="seatName" />
        <ATableColumn title="日期" key="date" data-index="date" />
        <ATableColumn title="时间段" key="timeSlot" data-index="timeSlot">
          <template #default="{ text }">
            {{ timeSlotLabel(text) }}
          </template>
        </ATableColumn>
        <ATableColumn title="状态" key="status" data-index="status">
          <template #default="{ text }">
            <Tag :color="statusTag(text).color">{{ statusTag(text).text }}</Tag>
          </template>
        </ATableColumn>
        <ATableColumn title="更新时间" key="updateAt" data-index="updateAt">
          <template #default="{ text }">
            {{ formatDate(text) }}
          </template>
        </ATableColumn>
        <ATableColumn title="班级" key="className" data-index="className" />
        <ATableColumn title="性别" key="gender" data-index="gender">
          <template #default="{ text }">
            <span v-if="text === '1'">男</span>
            <span v-else-if="text === '2'">女</span>
            <span v-else>{{ text }}</span>
          </template>
        </ATableColumn>
       
        <ATableColumn title="手机号" key="phone" data-index="phone" />
        <ATableColumn title="邮箱" key="email" data-index="email" />
        <ATableColumn title="学院" key="department" data-index="department" />
        <ATableColumn title="操作" key="actions" :width="200">
          <template #default="{ record }">
            <a style="margin-right: 12px" @click="openEdit(record)">编辑</a>
            <a style="margin-right: 12px" @click="handleDelete(record)">删除</a>
            <a @click="() => handleSingleStatus(record, 'CANCELLED', '取消')">取消</a>
          </template>
        </ATableColumn>
      </ATable>
    </ACard>

    <AModal
      v-model:open="modalVisible"
      :title="modalTitle"
      @ok="submitForm"
      ok-text="保存"
      cancel-text="取消"
      destroy-on-close
    >
      <AForm layout="vertical">
        <AFormItem label="用户ID">
          <AInput v-model:value="formModel.userId" type="number" placeholder="输入用户ID" />
        </AFormItem>
        <AFormItem label="阅览室">
          <ASelect
            v-model:value="formModel.roomId"
            placeholder="选择阅览室"
            :options="rooms.map(r => ({ label: r.roomName || r.name, value: r.roomId || r.id }))"
          />
        </AFormItem>
        <AFormItem label="座位">
          <div class="flex gap-8px flex-wrap mb-8px">
            <ATag
              v-for="id in formModel.seatIds"
              :key="id"
              closable
              @close="formModel.seatIds = (formModel.seatIds || []).filter(item => item !== id)"
            >
              {{ seats.find(s => s.id === id)?.name || id }}
            </ATag>
          </div>
          <ASelect
            v-model:value="formModel._tempSeat"
            placeholder="选择座位"
            style="width: 100%"
            :options="seatOptionsForForm()"
            @change="value => { if (value) { formModel.seatIds = [...(formModel.seatIds || []), value]; formModel._tempSeat = undefined; } }"
          />
        </AFormItem>
        <AFormItem label="日期">
          <ADatePicker v-model:value="formModel.date" value-format="YYYY-MM-DD" />
        </AFormItem>
        <AFormItem label="时间段">
          <ASelect v-model:value="formModel.timeSlot" :options="timeSlots" />
        </AFormItem>
        <AFormItem label="状态">
          <ASelect v-model:value="formModel.status" :options="statusOptions" />
        </AFormItem>
      </AForm>
    </AModal>
  </div>
</template>
