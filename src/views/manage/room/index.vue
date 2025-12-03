<script setup lang="tsx">
import { Button, Popconfirm, Tag } from 'ant-design-vue';
import { onActivated, watch } from 'vue';
import { onBeforeRouteUpdate, useRoute } from 'vue-router';
import { fetchGetRoomList } from '@/service/api';
import { useTable, useTableOperate, useTableScroll } from '@/hooks/common/table';
import { $t } from '@/locales';
import { enableStatusRecord } from '@/constants/business';
import { deleteBatchRoom, deleteRoom } from '@/service/api/room';
import RoomSearch from './modules/room-search.vue';
import RoomOperateDrawer from './modules/room-operate-drawer.vue';

const route = useRoute();

const { tableWrapperRef, scrollConfig } = useTableScroll();

const {
  columns,
  columnChecks,
  data,
  loading,
  getData,
  getDataByPage,
  mobilePagination,
  searchParams,
  resetSearchParams
} = useTable({
  apiFn: fetchGetRoomList,
  apiParams: {
    current: 1,
    size: 10
  },
  columns: () => [
    {
      key: 'floor',
      dataIndex: 'floor',
      title: '楼号',
      align: 'center',
      width: 64
    },
    {
      key: 'roomName',
      dataIndex: 'roomName',
      title: '阅览室',
      align: 'center',
      width: 100
    },
    {
      key: 'row',
      dataIndex: 'row',
      title: '座位行数',
      align: 'center',
      width: 120
    },
    {
      key: 'column',
      dataIndex: 'column',
      align: 'center',
      title: '座位列数',
      width: 120
    },
    {
      key: 'state',
      dataIndex: 'state',
      title: '阅览室状态',
      align: 'center',
      width: 100,
      customRender: ({ record }) => {
        if (record.state === null) {
          return null;
        }

        const tagMap: Record<Api.Common.EnableStatus, string> = {
          1: 'success',
          2: 'warning'
        };

        const label = $t(enableStatusRecord[record.state]);

        return <Tag color={tagMap[record.state]}>{label}</Tag>;
      }
    },
    {
      key: 'operate',
      title: $t('common.operate'),
      align: 'center',
      width: 130,
      customRender: ({ record }) => (
        <div class="flex-center gap-8px">
          <Button type="primary" ghost size="small" onClick={() => edit(record.roomId)}>
            {$t('common.edit')}
          </Button>
          <Popconfirm onConfirm={() => handleDelete(record.roomId)} title={$t('common.confirmDelete')}>
            <Button danger size="small">
              {$t('common.delete')}
            </Button>
          </Popconfirm>
        </div>
      )
    }
  ]
});

const {
  drawerVisible,
  operateType,
  editingData,
  handleAdd,
  handleEditRoom,
  checkedRowKeys,
  rowSelection,
  onBatchDeleted,
  onDeleted
  // closeDrawer
} = useTableOperate(data, getData);

async function handleBatchDelete() {
  // request
  await deleteBatchRoom(checkedRowKeys.value);
  onBatchDeleted();
}

async function handleDelete(roomId: number) {
  // request
  await deleteRoom(roomId);

  onDeleted();
}

function edit(roomId: number) {
  console.log(roomId);
  handleEditRoom(roomId);
}

onActivated(async () => {
  await getData();
});

onBeforeRouteUpdate(async (_to, _from, next) => {
  try {
    await getData();
  } catch (error) {
    console.error('getData failed', error);
  } finally {
    next();
  }
});

// 添加路由监听器，当路由参数变化时刷新数据
watch(
  () => route.fullPath,
  async () => {
    await getData();
  }
);
</script>

<template>
  <div class="min-h-500px flex-col-stretch gap-16px overflow-hidden lt-sm:overflow-auto">
    <RoomSearch v-model:model="searchParams" @reset="resetSearchParams" @search="getDataByPage" />
    <ACard
      title="阅览室列表"
      :bordered="false"
      :body-style="{ flex: 1, overflow: 'hidden' }"
      class="flex-col-stretch sm:flex-1-hidden card-wrapper"
    >
      <template #extra>
        <TableHeaderOperation
          v-model:columns="columnChecks"
          :disabled-delete="checkedRowKeys.length === 0"
          :loading="loading"
          @add="handleAdd"
          @delete="handleBatchDelete"
          @refresh="getData"
        />
      </template>
      <ATable
        ref="tableWrapperRef"
        :columns="columns"
        :data-source="data"
        :row-selection="rowSelection"
        :loading="loading"
        row-key="roomId"
        size="small"
        :pagination="mobilePagination"
        :scroll="scrollConfig"
        class="h-full"
      />
      <RoomOperateDrawer
        v-model:visible="drawerVisible"
        :operate-type="operateType"
        :row-data="editingData"
        @submitted="getDataByPage"
      />
    </ACard>
  </div>
</template>

<style scoped></style>
