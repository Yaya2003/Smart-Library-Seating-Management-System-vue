<script lang="ts" setup>
import { onMounted, reactive, ref, watch, computed } from 'vue';
import type { SelectProps } from 'ant-design-vue';
import { message, Modal, Tag, Input } from 'ant-design-vue';
import dayjs from 'dayjs';
import type { Key } from 'ant-design-vue/es/table/interface';
import { adminListReservations, adminBatchDeleteReservation, batchUpdateReservationStatus, batchSaveReservationAdmin } from '@/service/api/reservation';
import { getFloors, getRoomsByFloor, getAllRooms } from '@/service/api/room';
import { fetchClassList, fetchCollegeList } from '@/service/api';
import { listSeats } from '@/service/api/seat';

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
  timeSlot?: string;
  status?: string;
  className?: string;
  department?: string;
  collegeId?: number;
  classId?: number;
  gender?: string;
  age?: number;
  userId?: number | string;
  phone?: string;
  email?: string;
  seatId?: number;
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

// 性别映射
const genderMap = {
  '1': '男',
  '2': '女'
};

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
  try {
    const parsed = dayjs(text);
    return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm') : '';
  } catch {
    return text;
  }
}

async function loadRooms() {
  try {
    const roomApi = floorValue.value != null ? getRoomsByFloor : getAllRooms;
    const res = await roomApi(floorValue.value as any);
    rooms.value = res.data || [];

    // 只有当没有选择房间时才设置默认值
    if (!query.roomId && rooms.value.length) {
      const defaultRoom = rooms.value.find(r => r.status === 1) || rooms.value[0];
      query.roomId = defaultRoom.roomId || defaultRoom.id;
    }
  } catch (error) {
    console.error('加载房间失败:', error);
    message.error('加载房间失败');
  }
}

async function loadSeats(roomId?: number) {
  if (!roomId) {
    seats.value = [];
    return;
  }
  try {
    const res = await listSeats({ roomId });
    seats.value = res.data || [];
  } catch (error) {
    console.error('加载座位失败:', error);
    seats.value = [];
  }
}

async function loadList() {
  loading.value = true;
  try {
    // 构建查询参数，过滤掉空值
    const params: any = {};
    Object.keys(query).forEach(key => {
      const value = (query as any)[key];
      if (value !== undefined && value !== '' && value !== null) {
        params[key] = value;
      }
    });

    const res = await adminListReservations(params);
    const raw = (res.data || []) as any[];

    // 排序：按日期+时间槽倒序，让最新的在前面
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

    // 重置分页到第一页
    pagination.value.current = 1;

    // 分页处理
    const { current, pageSize } = pagination.value;
    const start = (current - 1) * pageSize;
    const end = start + pageSize;
    tableData.value = raw.slice(start, end);
  } catch (error) {
    console.error('加载预约列表失败:', error);
    message.error('加载预约列表失败');
    dataSource.value = [];
    tableData.value = [];
    pagination.value.total = 0;
  } finally {
    loading.value = false;
  }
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
  formModel._tempSeat = undefined;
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
  try {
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

    // 加载座位布局
    await loadSeats(formModel.roomId);
    modalTitle.value = '编辑预约';
    modalVisible.value = true;
  } catch (error) {
    console.error('编辑预约失败:', error);
    message.error('编辑预约失败');
  }
}

async function submitForm() {
  if (!formModel.userId) {
    message.error('请填写用户ID');
    return;
  }

  if (!formModel.roomId) {
    message.error('请选择房间');
    return;
  }

  if (!formModel.seatIds?.length) {
    message.error('请选择至少一个座位');
    return;
  }

  if (!formModel.date) {
    message.error('请选择日期');
    return;
  }

  if (!formModel.timeSlot) {
    message.error('请选择时间段');
    return;
  }

  try {
    // 编辑操作
    if (formModel.reservationIds?.length && formModel.reservationId) {
      await batchUpdateReservationStatus({
        ids: formModel.reservationIds,
        status: formModel.status || 'PENDING'
      });

      message.success('预约更新成功');
      modalVisible.value = false;
      loadList();
      return;
    }

    // 新增操作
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

    if (result.data && result.data.success !== undefined) {
      if (result.data.success > 0) {
        message.success(`成功创建${result.data.success}个预约`);
      } else {
        const failedMsg = result.data.failed || '所有座位都预约失败';
        message.error(`创建失败: ${failedMsg}`);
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
        const ids = record.reservationIds && record.reservationIds.length
          ? record.reservationIds
          : [record.reservationId];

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
    content: `确认删除选中的${ids.length}个预约吗？`,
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
    content: `确认将选中预约标记为"${text}"吗？`,
    async onOk() {
      try {
        await batchUpdateReservationStatus({ ids, status });
        message.success('操作成功');
        selectedRowKeys.value = [];
        loadList();
      } catch (error) {
        console.error('批量操作失败:', error);
        message.error('操作失败');
      }
    }
  });
}

async function handleSingleStatus(record: any, status: string, text: string) {
  const ids = record.reservationIds && record.reservationIds.length
    ? record.reservationIds
    : [record.reservationId];

  Modal.confirm({
    title: '操作确认',
    content: `确认将当前预约标记为"${text}"吗？`,
    async onOk() {
      try {
        await batchUpdateReservationStatus({ ids, status });
        message.success('操作成功');
        loadList();
      } catch (error) {
        console.error('操作失败:', error);
        message.error('操作失败');
      }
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
  // 加载楼层
  getFloors().then(res => {
    floors.value = res.data || [];
    if (floors.value.length > 0) {
      floorValue.value = floors.value[0];
    }
  }).catch(error => {
    console.error('加载楼层失败:', error);
    floors.value = [];
  });

  // 初始化加载
  loadRooms().then(() => {
    if (query.roomId) {
      loadSeats(query.roomId);
    }
    loadList();
  });
});

function seatOptionsForForm() {
  return seats.value
    .filter(s => s.status === 1 || s.status === true) // 兼容不同状态表示方式
    .filter(s => !(formModel.seatIds || []).includes(s.id))
    .map(s => ({ label: s.name, value: s.id }));
}

const recordKey = (row: any) => row.reservationId || row.id || Math.random();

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

const columnChecks = ref<{ key: string; title: string; checked: boolean }[]>([
  { key: 'userId', title: '用户ID', checked: true },
  { key: 'userName', title: '用户姓名', checked: true },
  { key: 'roomName', title: '阅览室', checked: true },
  { key: 'seatName', title: '座位', checked: true },
  { key: 'date', title: '日期', checked: true },
  { key: 'timeSlot', title: '时间段', checked: true },
  { key: 'status', title: '状态', checked: true },
  { key: 'updateAt', title: '更新时间', checked: true },
  { key: 'className', title: '班级', checked: true },
  { key: 'gender', title: '性别', checked: true },
  { key: 'phone', title: '手机号', checked: true },
  { key: 'email', title: '邮箱', checked: true },
  { key: 'department', title: '学院', checked: true },
  { key: 'actions', title: '操作', checked: true }
]);

function isColumnVisible(key: string) {
  return columnChecks.value.find(col => col.key === key)?.checked !== false;
}

async function loadCollegeOptions(keyword = '') {
  collegeLoading.value = true;
  try {
    const res = await fetchCollegeList({
      current: 1,
      size: 10,
      collegeName: keyword || undefined
    });

    const records = Array.isArray((res as any)?.records)
      ? (res as any).records
      : Array.isArray((res as any)?.data?.records)
        ? (res as any).data.records
        : [];

    collegeOptions.value = (records || []).map(college => ({
      label: college.collegeName,
      value: college.collegeId
    }));
  } catch (error) {
    console.error('加载学院失败:', error);
    collegeOptions.value = [];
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

    classOptions.value = (records || []).map(item => ({
      label: item.className,
      value: item.classId
    }));
  } catch (error) {
    console.error('加载班级失败:', error);
    classOptions.value = [];
  } finally {
    classLoading.value = false;
  }
}

function handleCollegeChange(value: number | undefined, option: any) {
  query.collegeId = value;
  if (!value) {
    query.department = undefined;
    query.classId = undefined;
    query.className = undefined;
    classOptions.value = [];
  } else {
    query.department = option?.label;
  }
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
    message.warning('请选择学院后再搜索班级');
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
    message.warning('请选择学院后再选择班级');
    return;
  }
  loadClassOptions();
}

// 重置查询条件
function resetQuery() {
  Object.keys(query).forEach(key => {
    (query as any)[key] = undefined;
  });
  selectedRowKeys.value = [];
  loadList();
}

// 处理ID输入框的输入
function handleIdInput(value: string) {
  if (value === '') {
    query.reservationId = undefined;
  } else {
    query.reservationId = Number(value);
  }
}

// 处理ID查询
function handleIdSearch() {
  loadList();
}
</script>

<template>
  <div class="min-h-500px flex-col-stretch gap-16px overflow-hidden lt-sm:overflow-auto">
    <ACard title="预约管理" :bordered="false">

      

      <!-- 查询条件区：左边条件，右边查询/重置 -->
      <div class="flex gap-12px mb-12px flex-wrap items-center">
        <ASelect
          v-model:value="floorValue"
          allow-clear
          placeholder="楼层"
          style="width: 120px"
          :options="floors.map(f => ({ label: f + '楼', value: f }))"
          @change="value => { query.roomId = undefined; loadRooms(); }"
        />

        <ASelect
          v-model:value="query.roomId"
          allow-clear
          placeholder="房间"
          style="width: 180px"
          :options="rooms.map(r => ({ label: r.roomName || r.name, value: r.roomId || r.id }))"
          @change="value => { query.seatId = undefined; loadSeats(value); loadList(); }"
        />

        <ASelect
          v-model:value="query.seatId"
          allow-clear
          placeholder="座位"
          style="width: 150px"
          :options="seats.map(s => ({ label: s.name, value: s.id }))"
          @change="loadList"
        />

        <ADatePicker
          v-model:value="query.date"
          value-format="YYYY-MM-DD"
          placeholder="日期"
          style="width: 160px"
          @change="loadList"
        />

        <ASelect
          v-model:value="query.timeSlot"
          allow-clear
          placeholder="时间段"
          style="width: 150px"
          :options="timeSlots"
          @change="loadList"
        />

        <ASelect
          v-model:value="query.status"
          allow-clear
          placeholder="状态"
          style="width: 120px"
          :options="statusOptions"
          @change="loadList"
        />

        <AInput
          v-model:value="query.userId"
          allow-clear
          placeholder="用户ID"
          style="width: 150px"
          type="number"
          @pressEnter="loadList"
          @blur="loadList"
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

       

        <AInput
          v-model:value="query.phone"
          allow-clear
          placeholder="手机号"
          style="width: 160px"
          @pressEnter="loadList"
          @blur="loadList"
        />

        <AInput
          v-model:value="query.email"
          allow-clear
          placeholder="邮箱"
          style="width: 180px"
          @pressEnter="loadList"
          @blur="loadList"
        />

        <!-- 查询 / 重置 / 列设置 紧挨在邮箱后面 -->
        <AButton type="primary" @click="loadList">查询</AButton>
        <AButton @click="resetQuery">重置</AButton>
        <TableColumnSetting v-model:columns="columnChecks" />
      </div>
      <div class="flex gap-12px mb-12px flex-wrap items-center">
        <AButton type="primary" @click="openCreate">新增预约</AButton>
        <AButton
          @click="handleBatch('CHECKED_IN', '签到')"
          :disabled="!selectedRowKeys.length"
        >
          批量签到
        </AButton>
        <AButton
          @click="handleBatch('CANCELLED', '取消')"
          :disabled="!selectedRowKeys.length"
        >
          批量取消
        </AButton>
        <AButton
          @click="handleBatch('RELEASED', '释放')"
          :disabled="!selectedRowKeys.length"
        >
          批量释放
        </AButton>
        <AButton
          @click="handleBatch('BREACH', '违约')"
          :disabled="!selectedRowKeys.length"
        >
          批量违约
        </AButton>
        <AButton
          danger
          @click="handleBatchDelete"
          :disabled="!selectedRowKeys.length"
        >
          批量删除
        </AButton>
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
        <ATableColumn
          v-if="isColumnVisible('userId')"
          title="用户ID"
          key="userId"
          data-index="userId"
          width="100"
        />
        <ATableColumn
          v-if="isColumnVisible('userName')"
          title="用户姓名"
          key="userName"
          data-index="userName"
          width="120"
        />
        <ATableColumn
          v-if="isColumnVisible('roomName')"
          title="阅览室"
          key="roomName"
          data-index="roomName"
          width="120"
        />
        <ATableColumn
          v-if="isColumnVisible('seatName')"
          title="座位"
          key="seatName"
          data-index="seatName"
          width="100"
        />
        <ATableColumn
          v-if="isColumnVisible('date')"
          title="日期"
          key="date"
          data-index="date"
          width="120"
        />
        <ATableColumn
          v-if="isColumnVisible('timeSlot')"
          title="时间段"
          key="timeSlot"
          data-index="timeSlot"
          width="150"
        >
          <template #default="{ text }">
            {{ timeSlotLabel(text) }}
          </template>
        </ATableColumn>
        <ATableColumn
          v-if="isColumnVisible('status')"
          title="状态"
          key="status"
          data-index="status"
          width="100"
        >
          <template #default="{ text }">
            <Tag :color="statusTag(text).color">{{ statusTag(text).text }}</Tag>
          </template>
        </ATableColumn>
        <ATableColumn
          v-if="isColumnVisible('updateAt')"
          title="更新时间"
          key="updateAt"
          data-index="updateAt"
          width="160"
        >
          <template #default="{ text }">
            {{ formatDate(text) }}
          </template>
        </ATableColumn>
        <ATableColumn
          v-if="isColumnVisible('className')"
          title="班级"
          key="className"
          data-index="className"
          width="120"
        />
        <ATableColumn
          v-if="isColumnVisible('gender')"
          title="性别"
          key="gender"
          data-index="gender"
          width="80"
        >
          <template #default="{ text }">
            {{ genderMap[text as keyof typeof genderMap] || text }}
          </template>
        </ATableColumn>
        <ATableColumn
          v-if="isColumnVisible('phone')"
          title="手机号"
          key="phone"
          data-index="phone"
          width="140"
        />
        <ATableColumn
          v-if="isColumnVisible('email')"
          title="邮箱"
          key="email"
          data-index="email"
          width="180"
        />
        <ATableColumn
          v-if="isColumnVisible('department')"
          title="学院"
          key="department"
          data-index="department"
          width="120"
        />
        <ATableColumn
          v-if="isColumnVisible('actions')"
          title="操作"
          key="actions"
          fixed="right"
          width="200"
        >
          <template #default="{ record }">
            <div class="flex gap-2">
              <a @click="openEdit(record)">编辑</a>
              <a @click="handleDelete(record)">删除</a>
              <a @click="() => handleSingleStatus(record, 'CANCELLED', '取消')">取消</a>
            </div>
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
      width="600px"
    >
      <AForm layout="vertical">
        <AFormItem label="用户ID" required>
          <AInput
            v-model:value="formModel.userId"
            type="number"
            placeholder="输入用户ID"
          />
        </AFormItem>

        <AFormItem label="阅览室" required>
          <ASelect
            v-model:value="formModel.roomId"
            placeholder="选择阅览室"
            :options="rooms.map(r => ({ label: r.roomName || r.name, value: r.roomId || r.id }))"
          />
        </AFormItem>

        <AFormItem label="座位" required>
          <div class="flex gap-2 flex-wrap mb-2">
            <ATag
              v-for="id in formModel.seatIds"
              :key="id"
              closable
              @close="formModel.seatIds = (formModel.seatIds || []).filter(item => item !== id)"
              class="mb-1"
            >
              {{ seats.find(s => s.id === id)?.name || id }}
            </ATag>
          </div>

          <ASelect
            v-model:value="formModel._tempSeat"
            placeholder="选择座位"
            style="width: 100%"
            :options="seatOptionsForForm()"
            :disabled="!formModel.roomId"
            @change="value => {
              if (value) {
                formModel.seatIds = [...(formModel.seatIds || []), value];
                formModel._tempSeat = undefined;
              }
            }"
          />
          <div class="text-gray-500 text-xs mt-1">
            已选择 {{ formModel.seatIds?.length || 0 }} 个座位
          </div>
        </AFormItem>

        <div class="grid grid-cols-2 gap-4">
          <AFormItem label="日期" required>
            <ADatePicker
              v-model:value="formModel.date"
              value-format="YYYY-MM-DD"
              style="width: 100%"
            />
          </AFormItem>

          <AFormItem label="时间段" required>
            <ASelect
              v-model:value="formModel.timeSlot"
              :options="timeSlots"
              style="width: 100%"
            />
          </AFormItem>
        </div>

        <AFormItem label="状态">
          <ASelect
            v-model:value="formModel.status"
            :options="statusOptions"
            style="width: 100%"
          />
        </AFormItem>
      </AForm>
    </AModal>
  </div>
</template>

<style scoped>
:deep(.ant-tag) {
  margin-right: 0;
}
</style>
