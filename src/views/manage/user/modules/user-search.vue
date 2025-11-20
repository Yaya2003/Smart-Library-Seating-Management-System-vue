<script setup lang="ts">
import { computed, ref } from 'vue';
import { $t } from '@/locales';
import { useAntdForm, useFormRules } from '@/hooks/common/form';
import { userGenderOptions } from '@/constants/business';
import { translateOptions } from '@/utils/common';

defineOptions({
  name: 'UserSearch'
});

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
  resetFields();
  emit('reset');
  emit('search');
}

async function search() {
  await validate();
  emit('search');
}

const stateOptions = ref<any>([
  { label: '可用', value: '1' },
  { label: '禁用', value: '2' }
]);

const classNameOptions = ref<any>([
  { label: '智能科学与技术', value: '智能科学与技术' },
  { label: '计算机科学与技术', value: '计算机科学与技术' }
]);

const departmentOptions = ref<any>([
  { label: '信息与智能工程学院', value: '信息与智能工程学院' },
  { label: '艺术学院', value: '艺术学院' }
]);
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
          <AFormItem label="学号" name="userId" class="m-0">
            <AInput v-model:value="model.userId" placeholder="请输入学号" />
          </AFormItem>
        </ACol>
        <ACol :span="24" :md="12" :lg="6">
          <AFormItem :label="$t('page.manage.user.userName')" name="userName" class="m-0">
            <AInput v-model:value="model.userName" :placeholder="$t('page.manage.user.form.userName')" />
          </AFormItem>
        </ACol>
        <ACol :span="24" :md="12" :lg="6">
          <AFormItem :label="$t('page.manage.user.userGender')" name="gender" class="m-0">
            <ASelect
              v-model:value="model.gender"
              :placeholder="$t('page.manage.user.form.userGender')"
              :options="translateOptions(userGenderOptions)"
              clearable
            />
          </AFormItem>
        </ACol>
        <ACol :span="24" :md="12" :lg="6">
          <AFormItem label="学院" name="department" class="m-0">
            <ASelect v-model:value="model.department" placeholder="请选择学院" :options="departmentOptions" clearable />
          </AFormItem>
        </ACol>
        <ACol :span="24" :md="12" :lg="6">
          <AFormItem label="班级" name="className" class="m-0">
            <ASelect v-model:value="model.className" placeholder="请选择班级" :options="classNameOptions" clearable />
          </AFormItem>
        </ACol>
        <ACol :span="24" :md="12" :lg="6">
          <AFormItem :label="$t('page.manage.user.userStatus')" name="state" class="m-0">
            <ASelect
              v-model:value="model.state"
              :placeholder="$t('page.manage.user.form.userStatus')"
              :options="stateOptions"
              clearable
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
