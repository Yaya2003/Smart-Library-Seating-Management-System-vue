<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { SelectProps } from 'ant-design-vue';
import { useAntdForm, useFormRules } from '@/hooks/common/form';
import { $t } from '@/locales';
import { enableStatusOptions, userGenderOptions } from '@/constants/business';
import { fetchClassList, fetchCollegeList, saveOrUpdateUser } from '@/service/api';
import { useAuthStore } from '@/store/modules/auth';

defineOptions({ name: 'UserOperateDrawer' });

type Mode = 'student' | 'teacher' | 'admin';

interface Props {
  operateType: AntDesign.TableOperateType;
  rowData?: Api.SystemManage.User | null;
  mode: Mode;
}

const props = defineProps<Props>();

interface Emits {
  (e: 'submitted'): void;
}

const emit = defineEmits<Emits>();

const visible = defineModel<boolean>('visible', { default: false });

const { formRef, validate, resetFields } = useAntdForm();
const { defaultRequiredRule } = useFormRules();

const title = computed(() => {
  const titles: Record<AntDesign.TableOperateType, string> = {
    add: props.mode === 'teacher' ? '新增老师' : $t('page.manage.user.addUser'),
    edit: props.mode === 'teacher' ? '编辑老师' : $t('page.manage.user.editUser')
  };
  return titles[props.operateType];
});

type Model = Pick<
  Api.SystemManage.User,
  'userId' | 'userName' | 'gender' | 'phone' | 'email' | 'roles' | 'state' | 'className' | 'department'
> & { classId?: number | null; collegeId?: number | null };

function createDefaultModel(): Model {
  return {
    userId: null as any,
    userName: '',
    gender: '1',
    phone: '',
    email: '',
    roles: props.mode === 'teacher' ? ['R_ADMIN'] : props.mode === 'admin' ? ['R_SUPER'] : ['R_USER'],
    state: '1',
    faceInfo: 0, // 默认未注册
    className: '',
    department: '',
    classId: null,
    collegeId: null
  };
}

const model = ref<Model>(createDefaultModel());

const requiredKeys = computed<(keyof Model)[]>(() =>
  props.mode === 'teacher' || props.mode === 'admin'
    ? ['userId', 'userName', 'state', 'collegeId']
    : ['userId', 'userName', 'state', 'collegeId', 'classId']
);

const formRules = computed<Record<string, App.Global.FormRule>>(() => {
  const obj: Record<string, App.Global.FormRule> = {};
  requiredKeys.value.forEach(key => (obj[key] = defaultRequiredRule));
  return obj;
});

const useAuth = useAuthStore();
const roleOptions = computed(() => {
  const options = [
    { label: '学生', value: 'R_USER' },
    { label: '老师', value: 'R_ADMIN' }
  ];
  if (useAuth.userInfo.roles.includes('R_SUPER')) {
    options.push({ label: '管理员', value: 'R_SUPER' });
  }
  if (props.mode === 'teacher') {
    return options.filter(item => item.value === 'R_ADMIN');
  }
  if (props.mode === 'admin') {
    return options.filter(item => item.value === 'R_SUPER');
  }
  return options;
});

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
    ensureCurrentCollegeOption();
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
    ensureCurrentClassOption();
  } finally {
    classLoading.value = false;
  }
}

function ensureCurrentCollegeOption() {
  const { collegeId, department } = model.value;
  if (!collegeId || !department) return;
  if (!collegeOptions.value?.some(opt => opt?.value === collegeId)) {
    collegeOptions.value = [...(collegeOptions.value || []), { label: department, value: collegeId }];
  }
}

function ensureCurrentClassOption() {
  const { classId, className } = model.value;
  if (!classId || !className) return;
  if (!classOptions.value?.some(opt => opt?.value === classId)) {
    classOptions.value = [...(classOptions.value || []), { label: className, value: classId }];
  }
}

function handleCollegeChange(value: number | null, option: any) {
  model.value.collegeId = value ?? null;
  model.value.department = option?.label || '';
  model.value.classId = null;
  model.value.className = '';
  classOptions.value = [];
  if (value) {
    loadClassOptions();
  }
}

function handleCollegeClear() {
  model.value.department = '';
  model.value.collegeId = null;
  model.value.classId = null;
  model.value.className = '';
  classOptions.value = [];
}

function handleCollegeOpen(open: boolean) {
  if (open && !collegeOptions.value?.length) {
    loadCollegeOptions();
  }
}

function handleClassSearch(keyword: string) {
  if (!model.value.collegeId) {
    window.$message?.warning('请选择学院后再搜索班级');
    return;
  }
  loadClassOptions(keyword);
}

function handleClassChange(value: number | null, option: any) {
  model.value.classId = value ?? null;
  model.value.className = option?.label || '';
}

function handleClassOpen(open: boolean) {
  if (!open) return;
  if (!model.value.collegeId) {
    window.$message?.warning('请选择学院后再选择班级');
    return;
  }
  loadClassOptions();
}

async function handleInitModel() {
  model.value = createDefaultModel();
  if (props.operateType === 'edit' && props.rowData) {
    Object.assign(model.value, props.rowData);
    if (props.mode === 'teacher') {
      model.value.roles = ['R_ADMIN'];
    } else if (props.mode === 'admin') {
      model.value.roles = ['R_SUPER'];
    }
  }

  await loadCollegeOptions();
  ensureCurrentCollegeOption();
  if (model.value.collegeId) {
    await loadClassOptions();
    ensureCurrentClassOption();
  } else {
    classOptions.value = [];
  }
}

function closeDrawer() {
  visible.value = false;
}

async function handleSubmit() {
  await validate();
  if (typeof model.value.roles === 'string') {
    model.value.roles = [model.value.roles];
  }
  await saveOrUpdateUser(model.value as any);
  window.$message?.success($t('common.updateSuccess'));
  closeDrawer();
  emit('submitted');
}

watch(
  () => props.mode,
  () => {
    model.value = createDefaultModel();
  }
);

watch(
  () => visible.value,
  async val => {
    if (val) {
      resetFields();
      await handleInitModel();
    }
  }
);
</script>

<template>
  <ADrawer v-model:open="visible" :title="title" :width="360">
    <AForm ref="formRef" layout="vertical" :model="model" :rules="formRules">
      <AFormItem :label="mode === 'teacher' ? '工号' : '学号'" name="userId">
        <AInput v-model:value="model.userId" :placeholder="mode === 'teacher' ? '工号' : '学号'" />
      </AFormItem>
      <AFormItem :label="$t('page.manage.user.userName')" name="userName">
        <AInput v-model:value="model.userName" :placeholder="$t('page.manage.user.form.userName')" />
      </AFormItem>
      <AFormItem :label="$t('page.manage.user.userGender')" name="gender">
        <ARadioGroup v-model:value="model.gender">
          <ARadio v-for="item in userGenderOptions" :key="item.value" :value="item.value">
            {{ $t(item.label) }}
          </ARadio>
        </ARadioGroup>
      </AFormItem>
      <AFormItem :label="$t('page.manage.user.userPhone')" name="phone">
        <AInput v-model:value="model.phone" :placeholder="$t('page.manage.user.form.userPhone')" />
      </AFormItem>
      <AFormItem :label="$t('page.manage.user.userEmail')" name="email">
        <AInput v-model:value="model.email" :placeholder="$t('page.manage.user.form.userEmail')" />
      </AFormItem>
      <AFormItem :label="$t('page.manage.user.userStatus')" name="state">
        <ARadioGroup v-model:value="model.state">
          <ARadio v-for="item in enableStatusOptions" :key="item.value" :value="item.value">
            {{ $t(item.label) }}
          </ARadio>
        </ARadioGroup>
      </AFormItem>
      <AFormItem label="学院" name="collegeId">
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
      <AFormItem v-if="mode === 'student'" label="班级" name="classId">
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
      <AFormItem :label="$t('page.manage.user.userRole')" name="roles">
        <ASelect
          v-model:value="model.roles"
          :multiple="true"
          :options="roleOptions"
          :placeholder="$t('page.manage.user.form.userRole')"
        />
      </AFormItem>
      <AFormItem label="人脸信息" name="faceInfo" v-if="operateType === 'edit'">
        <ARadioGroup v-model:value="model.faceInfo">
          <ARadio :value="0">未注册</ARadio>
          <ARadio :value="1">已注册</ARadio>
        </ARadioGroup>
      </AFormItem>
    </AForm>
    <template #footer>
      <ASpace :size="16">
        <AButton @click="closeDrawer">{{ $t('common.cancel') }}</AButton>
        <AButton type="primary" @click="handleSubmit">{{ $t('common.confirm') }}</AButton>
      </ASpace>
    </template>
  </ADrawer>
</template>

<style scoped></style>
