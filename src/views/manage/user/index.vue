<script setup lang="tsx">
import { Button, Popconfirm, Tag, Upload } from 'ant-design-vue';
import type { UploadProps } from 'ant-design-vue';
import { computed, watchEffect } from 'vue';
import { useRoute } from 'vue-router';
import { deleteBatchUser, deleteUser, fetchGetUserList, importStudents, importTeachers } from '@/service/api';
import { getServiceBaseURL } from '@/utils/service';
import { useTable, useTableOperate, useTableScroll } from '@/hooks/common/table';
import { $t } from '@/locales';
import { enableStatusRecord, userGenderRecord } from '@/constants/business';
import { getAuthorization } from '@/service/request/shared';
import UserOperateDrawer from './modules/user-operate-drawer.vue';
import UserSearch from './modules/user-search.vue';

const { tableWrapperRef, scrollConfig } = useTableScroll();
const route = useRoute();
const mode = computed<'student' | 'teacher' | 'admin'>(() => (route.meta?.mode as any) || 'student');
const roleFilter = computed(
  () =>
    (route.meta as any)?.role || (mode.value === 'teacher' ? 'R_ADMIN' : mode.value === 'admin' ? 'R_SUPER' : 'R_USER')
);
const isTeacherPage = computed(() => mode.value === 'teacher');
const isAdminPage = computed(() => mode.value === 'admin');
const isProxy = import.meta.env.DEV && import.meta.env.VITE_HTTP_PROXY === 'Y';
const downloadBaseURL = getServiceBaseURL(import.meta.env, isProxy).baseURL;

const idTitle = computed(() => {
  if (mode.value === 'teacher') return '工号';
  if (mode.value === 'admin') return 'ID号';
  return '学号';
});

const nameTitle = computed(() => {
  if (mode.value === 'admin') return '管理员名';
  if (mode.value === 'teacher') return '老师名';
  return $t('page.manage.user.userName');
});

const statusTitle = computed(() => {
  if (mode.value === 'admin') return '管理员状态';
  if (mode.value === 'teacher') return '老师状态';
  return $t('page.manage.user.userStatus');
});

enum Roles {
  SUPER = '管理员',
  ADMIN = '老师',
  USER = '学生'
}

const rolesMap: Record<string, string> = {
  R_SUPER: Roles.SUPER,
  R_ADMIN: Roles.ADMIN,
  R_USER: Roles.USER,
  R_TEACHER: Roles.ADMIN // 兼容老数据
};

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
  apiFn: fetchGetUserList,
  apiParams: {
    current: 1,
    size: 10,
    role: roleFilter.value
  },
  columns: () => {
    const base = [
      {
        key: 'userId',
        title: idTitle.value,
        dataIndex: 'userId',
        align: 'center',
        width: 100
      },
      {
        key: 'userName',
        dataIndex: 'userName',
        title: nameTitle.value,
        align: 'center',
        minWidth: 64
      },
      {
        key: 'gender',
        title: $t('page.manage.user.userGender'),
        align: 'center',
        dataIndex: 'gender',
        width: 60,
        customRender: ({ record }) => {
          if (record.gender === null) return null;
          const tagMap: Record<Api.SystemManage.UserGender, string> = { '1': 'processing', '2': 'error' };
          const label = $t(userGenderRecord[record.gender]);
          return <Tag color={tagMap[record.gender]}>{label}</Tag>;
        }
      },
      {
        key: 'age',
        dataIndex: 'age',
        title: '年龄',
        align: 'center',
        width: 60
      },
      {
        key: 'phone',
        dataIndex: 'phone',
        title: $t('page.manage.user.userPhone'),
        align: 'center',
        minWidth: 120
      },
      {
        key: 'email',
        dataIndex: 'email',
        title: $t('page.manage.user.userEmail'),
        align: 'center',
        minWidth: 200
      }
    ];

    if (!isAdminPage.value) {
      base.push({
        key: 'department',
        dataIndex: 'department',
        title: '学院',
        align: 'center',
        minWidth: 180
      });
    }

    if (mode.value === 'student') {
      base.push({
        key: 'className',
        dataIndex: 'className',
        title: '班级',
        align: 'center',
        minWidth: 180
      });
    }

    base.push(
      {
        key: 'faceInfo',
        dataIndex: 'faceInfo',
        title: '人脸信息',
        align: 'center',
        width: 100,
        customRender: ({ record }) => {
          if (record.faceInfo === null || record.faceInfo === undefined) return null;
          const faceInfoMap: Record<number, { label: string; color: string }> = {
            0: { label: '未注册', color: 'error' },
            1: { label: '已注册', color: 'success' }
          };
          const info = faceInfoMap[record.faceInfo];
          if (!info) return record.faceInfo;
          return <Tag color={info.color}>{info.label}</Tag>;
        }
      },
      {
        key: 'roles',
        dataIndex: 'roles',
        title: '角色',
        align: 'center',
        width: 80,
        customRender: ({ record }) => {
          const roles = Array.isArray(record.roles) ? record.roles : [record.roles];
          return roles.map(role => rolesMap[role as keyof typeof rolesMap] || '未知角色').join(', ');
        }
      },
      {
        key: 'state',
        dataIndex: 'state',
        title: statusTitle.value,
        align: 'center',
        width: 100,
        customRender: ({ record }) => {
          if (record.state === null) return null;
          const tagMap: Record<Api.Common.EnableStatus, string> = { '1': 'success', '2': 'warning' };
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
            <Button type="primary" ghost size="small" onClick={() => edit(record.userId)}>
              {$t('common.edit')}
            </Button>
            <Popconfirm title={$t('common.confirmDelete')} onConfirm={() => handleDelete(record.userId)}>
              <Button danger size="small">
                {$t('common.delete')}
              </Button>
            </Popconfirm>
          </div>
        )
      }
    );

    return base;
  }
});

const {
  drawerVisible,
  operateType,
  editingData,
  handleAdd,
  handleEdit,
  checkedRowKeys,
  rowSelection,
  onBatchDeleted,
  onDeleted
} = useTableOperate(data, getData);

async function handleBatchDelete() {
  await deleteBatchUser(checkedRowKeys.value);
  onBatchDeleted();
}

async function handleDelete(userId: number) {
  await deleteUser(userId);
  onDeleted();
}

function edit(id: number) {
  handleEdit(id);
}

const uploadProps: UploadProps = {
  showUploadList: false,
  async beforeUpload(file) {
    const formData = new FormData();
    formData.append('file', file as File);
    if (mode.value === 'teacher') {
      await importTeachers(formData);
    } else if (mode.value === 'student') {
      await importStudents(formData);
    } else {
      window.$message?.warning('管理员暂不支持导入，请手动新增');
      return false;
    }
    window.$message?.success('导入成功');
    getData();
    return false;
  }
};

async function handleDownloadTemplate() {
  const type = isTeacherPage.value ? 'teacher' : 'student';
  const filename = isTeacherPage.value ? '老师导入模板.xlsx' : '学生导入模板.xlsx';
  const Authorization = getAuthorization();
  if (!Authorization) {
    window.$message?.warning('请先登录');
    return;
  }

  const res = await fetch(`${downloadBaseURL}/systemManage/template/${type}`, {
    headers: { Authorization }
  });

  if (!res.ok) {
    window.$message?.error('下载失败，请稍后重试');
    return;
  }

  const blob = await res.blob();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  URL.revokeObjectURL(link.href);
  link.remove();
}

watchEffect(() => {
  if (searchParams) {
    // 固定角色筛选，防止重置时丢失
    (searchParams as any).role = roleFilter.value;
  }
});
</script>

<template>
  <div class="min-h-500px flex-col-stretch gap-16px overflow-hidden lt-sm:overflow-auto">
    <UserSearch v-model:model="searchParams" :mode="mode" @reset="resetSearchParams" @search="getDataByPage" />
    <ACard
      :title="mode === 'teacher' ? '老师管理' : mode === 'admin' ? '管理员管理' : $t('page.manage.user.title')"
      :bordered="false"
      :body-style="{ flex: 1, overflow: 'hidden' }"
      class="flex-col-stretch sm:flex-1-hidden card-wrapper"
    >
      <template #extra>
        <div class="flex-center gap-8px">
          <Upload v-if="!isAdminPage" v-bind="uploadProps">
            <Button type="primary" ghost>{{ isTeacherPage ? '导入老师' : '导入学生' }}</Button>
          </Upload>
          <Button v-if="!isAdminPage" @click="handleDownloadTemplate">
            {{ isTeacherPage ? '导出老师模板' : '导出学生模板' }}
          </Button>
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
        row-key="userId"
        :pagination="mobilePagination"
        class="h-full"
      />

      <UserOperateDrawer
        v-model:visible="drawerVisible"
        :operate-type="operateType"
        :row-data="editingData"
        :mode="mode"
        @submitted="getDataByPage"
      />
    </ACard>
  </div>
</template>

<style scoped></style>
