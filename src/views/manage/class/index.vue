<script setup lang="tsx">
import { onMounted, ref } from 'vue';
import { Button, Popconfirm, Upload } from 'ant-design-vue';
import type { UploadProps } from 'ant-design-vue';
import { deleteClass, fetchClassList, fetchCollegeList, importClass, saveOrUpdateClass } from '@/service/api';
import { useTable, useTableOperate, useTableScroll } from '@/hooks/common/table';

const { tableWrapperRef, scrollConfig } = useTableScroll();

const collegeOptions = ref<{ label: string; value: number }[]>([]);
const collegeMap = ref<Record<number, string>>({});
const collegeLoading = ref(false);

async function loadColleges(keyword = '') {
  collegeLoading.value = true;
  try {
    const res = await fetchCollegeList({ current: 1, size: 10, collegeName: keyword || undefined });
    const options = (res?.records || []).map(item => ({ label: item.collegeName, value: item.collegeId }));
    collegeOptions.value = options;
    collegeMap.value = Object.fromEntries(options.map(i => [i.value, i.label]));
    ensureCollegeOptionByForm();
  } finally {
    collegeLoading.value = false;
  }
}

function ensureCollegeOptionByForm() {
  const { collegeId } = formModel.value;
  const label = collegeId ? collegeMap.value[collegeId] : '';
  if (!collegeId || !label) return;
  if (!collegeOptions.value.some(opt => opt.value === collegeId)) {
    collegeOptions.value = [...collegeOptions.value, { label, value: collegeId }];
  }
}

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
  apiFn: fetchClassList,
  apiParams: { current: 1, size: 10 },
  columns: () => [
    { key: 'classId', dataIndex: 'classId', title: 'ID', width: 80, align: 'center' },
    { key: 'className', dataIndex: 'className', title: '班级名称', align: 'center', minWidth: 160 },
    {
      key: 'collegeId',
      dataIndex: 'collegeId',
      title: '学院',
      align: 'center',
      minWidth: 180,
      customRender: ({ record }) => collegeMap.value[record.collegeId] || record.collegeId
    },
    { key: 'grade', dataIndex: 'grade', title: '年级', align: 'center', minWidth: 100 },
    { key: 'remark', dataIndex: 'remark', title: '备注', align: 'center', minWidth: 160 },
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
          <Popconfirm title="确认删除?" onConfirm={() => handleDelete(record.classId)}>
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
const formModel = ref<Partial<Api.SystemManage.ClassInfo>>({});

function handleAdd() {
  formModel.value = {};
  if (!collegeOptions.value.length) {
    loadColleges();
  }
  modalVisible.value = true;
}

function handleEdit(record: Api.SystemManage.ClassInfo) {
  formModel.value = { ...record };
  if (!collegeOptions.value.length) {
    loadColleges();
  } else {
    ensureCollegeOptionByForm();
  }
  modalVisible.value = true;
}

async function handleSave() {
  if (!formModel.value.className || !formModel.value.collegeId) {
    window.$message?.warning('请填写班级与学院');
    return;
  }
  await saveOrUpdateClass(formModel.value);
  window.$message?.success('保存成功');
  modalVisible.value = false;
  getDataByPage();
}

async function handleDelete(id: number) {
  await deleteClass(id);
  window.$message?.success('删除成功');
  onBatchDeleted();
}

async function handleBatchDelete() {
  const ids = checkedRowKeys.value as number[];
  for (const id of ids) {
    await deleteClass(id);
  }
  window.$message?.success('删除成功');
  onBatchDeleted();
}

const uploadProps: UploadProps = {
  showUploadList: false,
  async beforeUpload(file) {
    const form = new FormData();
    form.append('file', file as File);
    await importClass(form);
    window.$message?.success('导入成功');
    getDataByPage();
    return false;
  }
};

onMounted(() => {
  loadColleges();
});
</script>

<template>
  <div class="min-h-500px flex-col-stretch gap-16px overflow-hidden lt-sm:overflow-auto">
    <ACard
      title="班级管理"
      :bordered="false"
      :body-style="{ flex: 1, overflow: 'hidden' }"
      class="flex-col-stretch sm:flex-1-hidden card-wrapper"
    >
      <template #extra>
        <div class="flex-center gap-8px">
          <Upload v-bind="uploadProps">
            <AButton type="primary" ghost>导入班级</AButton>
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
        row-key="classId"
        :pagination="mobilePagination"
        class="h-full"
      />
    </ACard>

    <AModal v-model:open="modalVisible" title="班级信息" @ok="handleSave">
      <AForm layout="vertical">
        <AFormItem label="班级名称">
          <AInput v-model:value="formModel.className" placeholder="请输入班级名称" />
        </AFormItem>
        <AFormItem label="学院">
          <ASelect
            v-model:value="formModel.collegeId"
            show-search
            :filter-option="false"
            allow-clear
            :options="collegeOptions"
            :loading="collegeLoading"
            placeholder="输入学院名称搜索"
            @search="loadColleges"
            @dropdown-visible-change="open => open && loadColleges()"
          />
        </AFormItem>
        <AFormItem label="年级">
          <AInput v-model:value="formModel.grade" placeholder="请输入年级" />
        </AFormItem>
        <AFormItem label="备注">
          <AInput v-model:value="formModel.remark" placeholder="请输入备注" />
        </AFormItem>
      </AForm>
    </AModal>
  </div>
</template>

<style scoped></style>
