<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { SelectProps } from 'ant-design-vue';
import { $t } from '@/locales';
import { useAntdForm, useFormRules } from '@/hooks/common/form';
import { userGenderOptions } from '@/constants/business';
import { translateOptions } from '@/utils/common';
import { fetchClassList, fetchCollegeList } from '@/service/api';

defineOptions({
  name: 'UserSearch'
});

type Mode = 'student' | 'teacher' | 'admin';

const props = defineProps<{
  mode: Mode;
}>();

interface Emits {
  (e: 'reset'): void;
  (e: 'search'): void;
}

const emit = defineEmits<Emits>();

const { formRef, validate, resetFields } = useAntdForm();

const model = defineModel<Api.SystemManage.UserSearchParams>('model', { required: true });

type RuleKey = Extract<keyof Api.SystemManage.UserSearchParams, 'userEmail' | 'userPhone'>;

const rules = computed<Record<RuleKey, App.Global.FormRule>>(() => {
  const { patternRules } = useFormRules(); // inside computed to make locale reactive

  return {
    userEmail: patternRules.email,
    userPhone: patternRules.phone
  };
});

async function reset() {
  // 重置表单字段
  resetFields();

  // 手动重置学院和班级相关的数据
  model.value.collegeId = undefined;
  model.value.department = undefined;
  model.value.classId = undefined;
  model.value.className = undefined;

  // 清空下拉选项
  collegeOptions.value = [];
  classOptions.value = [];

  emit('reset');
  emit('search');}

async function search() {
  await validate();
  emit('search');
}

const stateOptions = ref([
  { label: '可用', value: '1' },
  { label: '禁用', value: '2' }
]);
const faceInfoOptions = ref([
  { label: '未注册', value: 0 },
  { label: '已注册', value: 1 }
]);
const collegeOptions = ref<SelectProps['options']>([]);
const classOptions = ref<SelectProps['options']>([]);
const collegeLoading = ref(false);
const classLoading = ref(false);

async function loadCollegeOptions(keyword = '') {
  collegeLoading.value = true;
  try {
    const res = await fetchCollegeList({ current: 1, size: 10, collegeName: keyword || undefined });
    const records = Array.isArray(res?.records)
      ? res.records
      : Array.isArray((res as any)?.data?.records)
        ? (res as any).data.records
        : [];
    collegeOptions.value = (records || []).map(college => ({ label: college.collegeName, value: college.collegeId }));
  } finally {
    collegeLoading.value = false;
  }
}

async function loadClassOptions(keyword = '') {
  if (!model.value.collegeId) {
    classOptions.value = [];
    return;
  }
  classLoading.value = true;
  try {
    const res = await fetchClassList({
      current: 1,
      size: 10,
      collegeId: model.value.collegeId,
      className: keyword || undefined
    });
    const records = Array.isArray(res?.records)
      ? res.records
      : Array.isArray((res as any)?.data?.records)
        ? (res as any).data.records
        : [];
    classOptions.value = (records || []).map(item => ({ label: item.className, value: item.classId }));
  } finally {
    classLoading.value = false;
  }
}

function handleCollegeChange(value: number | undefined, option: any) {
  model.value.collegeId = value;
  if (!value) {
    model.value.department = undefined;
    return;
  }
  model.value.department = option?.label;
}

function handleCollegeClear() {
  model.value.department = undefined;
  model.value.collegeId = undefined;
}

function handleCollegeOpen(open: boolean) {
  if (open && !collegeOptions.value?.length) {
    loadCollegeOptions();
  }
}

function handleClassSearch(keyword: string) {
  if (model.value.collegeId == null) {
    window.$message?.warning('请选择学院后再搜索班级');
    classOptions.value = [];
    return;
  }
  loadClassOptions(keyword);
}

function handleClassChange(value: number | undefined, option: any) {
  model.value.classId = value;
  if (!value) {
    model.value.className = undefined;
    return;
  }
  model.value.className = option?.label;
}

function handleClassOpen(open: boolean) {
  if (!open) return;
  if (model.value.collegeId == null) {
    window.$message?.warning('请选择学院后再选择班级');
    return;
  }
  loadClassOptions();
}

watch(
  () => model.value.collegeId,
  newVal => {
    if (!newVal) {
      model.value.className = undefined;
      model.value.classId = undefined;
      classOptions.value = [];
    } else {
      loadClassOptions();
    }
  }
);

const idLabel = computed(() => {
  if (props.mode === 'teacher') return '工号';
  if (props.mode === 'admin') return 'ID卡';
  return '学号';
});

const nameLabel = computed(() => {
  if (props.mode === 'admin') return '管理员名';
  if (props.mode === 'teacher') return '老师名';
  return $t('page.manage.user.userName');
});

const statusLabel = computed(() => {
  if (props.mode === 'admin') return '管理员状态';
  if (props.mode === 'teacher') return '老师状态';
  return $t('page.manage.user.userStatus');
});

const showDepartment = computed(() => props.mode !== 'admin');
const showClass = computed(() => props.mode === 'student');
</script>

<template>
  <ACard :title="$t('common.search')" :bordered="false" class="card-wrapper">
    <AForm
      ref="formRef"
      :model="model"
      :rules="rules"
      :label-col="{
        span: 5,
        md: 7
      }"
    >
      <ARow :gutter="[16, 16]" wrap>
        <ACol :span="24" :md="12" :lg="6">
          <AFormItem :label="idLabel" name="userId" class="m-0">
            <AInput v-model:value="model.userId" :placeholder="`请输入${idLabel}`" />
          </AFormItem>
        </ACol>
        <ACol :span="24" :md="12" :lg="6">
          <AFormItem :label="nameLabel" name="userName" class="m-0">
            <AInput v-model:value="model.userName" :placeholder="`请输入${nameLabel}`" />
          </AFormItem>
        </ACol>
        <ACol :span="24" :md="12" :lg="6">
          <AFormItem :label="$t('page.manage.user.userGender')" name="gender" class="m-0">
            <ASelect
              v-model:value="model.gender"
              :placeholder="$t('page.manage.user.form.userGender')"
              :options="translateOptions(userGenderOptions)"
              allow-clear
            />
          </AFormItem>
        </ACol>
        <ACol v-if="showDepartment" :span="24" :md="12" :lg="6">
          <AFormItem label="学院" name="collegeId" class="m-0">
            <ASelect
              v-model:value="model.collegeId"
              show-search
              :filter-option="false"
              allow-clear
              option-label-prop="label"
              :options="collegeOptions"
              :loading="collegeLoading"
              placeholder="输入学院名称搜索"
              @search="loadCollegeOptions"
              @dropdown-visible-change="handleCollegeOpen"
              @change="handleCollegeChange"
              @clear="handleCollegeClear"
            />
          </AFormItem>
        </ACol>
        <ACol v-if="showClass" :span="24" :md="12" :lg="6">
          <AFormItem label="班级" name="classId" class="m-0">
            <ASelect
              v-model:value="model.classId"
              show-search
              :filter-option="false"
              allow-clear
              option-label-prop="label"
              :options="classOptions"
              :loading="classLoading"
              :not-found-content="model.collegeId ? '暂无相关班级' : '请选择学院后再搜索班级'"
              placeholder="输入班级名称搜索"
              @search="handleClassSearch"
              @dropdown-visible-change="handleClassOpen"
              @change="handleClassChange"
            />
          </AFormItem>
        </ACol>
        <ACol :span="24" :md="12" :lg="6">
          <AFormItem :label="statusLabel" name="state" class="m-0">
            <ASelect
              v-model:value="model.state"
              :placeholder="$t('page.manage.user.form.userStatus')"
              :options="stateOptions"
              allow-clear
            />
          </AFormItem>
        </ACol>
        <ACol :span="24" :md="12" :lg="6">
          <AFormItem label="人脸信息" name="faceInfo" class="m-0">
            <ASelect
              v-model:value="model.faceInfo"
              placeholder="请选择人脸信息状态"
              :options="faceInfoOptions"
              allow-clear
            />
          </AFormItem>
        </ACol>
        <div class="flex-1">
          <AFormItem class="m-0">
            <div class="w-full flex-y-center justify-end gap-12px">
              <AButton @click="reset">
                <template #icon>
                  <icon-ic-round-refresh class="align-sub text-icon" />
                </template>
                <span class="ml-8px">{{ $t('common.reset') }}</span>
              </AButton>
              <AButton type="primary" ghost @click="search">
                <template #icon>
                  <icon-ic-round-search class="align-sub text-icon" />
                </template>
                <span class="ml-8px">{{ $t('common.search') }}</span>
              </AButton>
            </div>
          </AFormItem>
        </div>
      </ARow>
    </AForm>
  </ACard>
</template>

<style scoped></style>
