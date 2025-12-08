<script setup lang="tsx">
import { ref } from 'vue';
import { Button, Popconfirm, Upload } from 'ant-design-vue';
import type { UploadProps } from 'ant-design-vue';
import { deleteCollege, fetchCollegeList, importCollege, saveOrUpdateCollege } from '@/service/api';
import { useTable, useTableOperate, useTableScroll } from '@/hooks/common/table';

const { tableWrapperRef, scrollConfig } = useTableScroll();

const {
  columns,
  columnChecks,
  data,
  getData,
  getDataByPage,
  loading,
  mobilePagination,
  searchParams,
  resetSearchParams
} = useTable({
  apiFn: fetchCollegeList,
  apiParams: {
    current: 1,
    size: 10
  },
  columns: () => [
    { key: 'collegeId', dataIndex: 'collegeId', title: 'ID', width: 80, align: 'center' },
    { key: 'collegeName', dataIndex: 'collegeName', title: '学院名称', align: 'center', minWidth: 160 },
    { key: 'collegeCode', dataIndex: 'collegeCode', title: '编码', align: 'center', minWidth: 120 },
    { key: 'remark', dataIndex: 'remark', title: '备注', align: 'center', minWidth: 180 },
    {
      key: 'operate',
      title: '操作',
      width: 140,
      align: 'center',
      customRender: ({ record }) => (
        <div class="flex-center gap-8px">
          <Button type="primary" ghost size="small" onClick={() => handleEdit(record)}>
            编辑
          </Button>
          <Popconfirm title="确认删除?" onConfirm={() => handleDelete(record.collegeId)}>
            <Button danger size="small">
              删除
            </Button>
          </Popconfirm>
        </div>
      )
    }
  ]
});

const { checkedRowKeys, rowSelection, onBatchDeleted } = useTableOperate(data, getData);

const modalVisible = ref(false);
const formModel = ref<Partial<Api.SystemManage.College>>({});

function handleAdd() {
  formModel.value = {};
  modalVisible.value = true;
}

function handleEdit(record: Api.SystemManage.College) {
  formModel.value = { ...record };
  modalVisible.value = true;
}

async function handleSave() {
  await saveOrUpdateCollege(formModel.value);
  window.$message?.success('保存成功');
  modalVisible.value = false;
  getDataByPage();
}

async function handleDelete(id: number) {
  await deleteCollege(id);
  window.$message?.success('删除成功');
  onBatchDeleted();
}

async function handleBatchDelete() {
  const ids = checkedRowKeys.value as number[];
  for (const id of ids) {
    await deleteCollege(id);
  }
  window.$message?.success('删除成功');
  onBatchDeleted();
}

const uploadProps: UploadProps = {
  showUploadList: false,
  async beforeUpload(file) {
    const form = new FormData();
    form.append('file', file as File);
    await importCollege(form);
    window.$message?.success('导入成功');
    getDataByPage();
    return false;
  }
};
</script>

<template>
  <div class="min-h-500px flex-col-stretch gap-16px overflow-hidden lt-sm:overflow-auto">
    <ACard
      title="学院管理"
      :bordered="false"
      :body-style="{ flex: 1, overflow: 'hidden' }"
      class="flex-col-stretch sm:flex-1-hidden card-wrapper"
    >
      <template #extra>
        <div class="flex-center gap-8px">
          <Upload v-bind="uploadProps">
            <AButton type="primary" ghost>导入学院</AButton>
          </Upload>
          <TableHeaderOperation
            v-model:columns="columnChecks"
            :disabled-delete="checkedRowKeys.length === 0"
            :loading="loading"
            @add="handleAdd"
            @delete="handleBatchDelete"
            @refresh="getData"
          />
        </div>
      </template>
      <ATable
        ref="tableWrapperRef"
        :columns="columns"
        :data-source="data"
        size="small"
        :row-selection="rowSelection"
        :scroll="scrollConfig"
        :loading="loading"
        row-key="collegeId"
        :pagination="mobilePagination"
        class="h-full"
      />
    </ACard>

    <AModal v-model:open="modalVisible" title="学院信息" @ok="handleSave">
      <AForm layout="vertical">
        <AFormItem label="学院名称">
          <AInput v-model:value="formModel.collegeName" placeholder="请输入学院名称" />
        </AFormItem>
        <AFormItem label="编码">
          <AInput v-model:value="formModel.collegeCode" placeholder="请输入编码" />
        </AFormItem>
        <AFormItem label="备注">
          <AInput v-model:value="formModel.remark" placeholder="请输入备注" />
        </AFormItem>
      </AForm>
    </AModal>
  </div>
</template>

<style scoped></style>
