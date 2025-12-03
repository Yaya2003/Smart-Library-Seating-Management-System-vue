<!-- src/views/UserCenter.vue -->
<script lang="ts" setup>
import { ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useAuthStore } from '@/store/modules/auth';
import { useCaptcha } from '@/hooks/business/captcha';
import { REG_EMAIL, REG_PHONE } from '@/constants/reg';
import { updateProfile } from '@/service/api';
import { changePassword } from '@/service/api/auth';
import RegisterFace from './modules/register-face.vue';

const route = useRoute();
const authStore = useAuthStore();
const userInfo = ref(authStore.userInfo);
const { loading } = useCaptcha();
const flag = ref<boolean>(false);
const showSecurityModal = ref(false);

// 添加监听路由变化，确保在路由切换时更新用户信息
watch(
  () => route.fullPath,
  () => {
    Object.assign(userInfo.value, authStore.userInfo);
  }
);

enum Roles {
  SUPER = '超级管理员',
  ADMIN = '老师',
  USER = '学生'
}

const rolesMap = {
  R_SUPER: Roles.SUPER,
  R_ADMIN: Roles.ADMIN,
  R_USER: Roles.USER
};

const saveUserInfo = async () => {
  const email = userInfo.value.email?.trim() || '';
  const phone = userInfo.value.phone?.trim() || '';

  if (email && !REG_EMAIL.test(email)) {
    window.$message?.error('请输入正确的邮箱');
    return;
  }

  if (phone && !REG_PHONE.test(phone)) {
    window.$message?.error('请输入正确的手机号');
    return;
  }

  const payload = {
    userName: userInfo.value.userName,
    email,
    phone,
    className: userInfo.value.className,
    department: userInfo.value.department,
    gender: userInfo.value.gender,
    age: userInfo.value.age
  };
  await updateProfile(payload);
  window.$message?.success('修改个人信息成功');
};

const passwordForm = ref({
  oldPassword: '',
  newPassword: '',
  confirmPassword: ''
});

const savingPassword = ref(false);

const savePassword = async () => {
  if (!passwordForm.value.oldPassword || !passwordForm.value.newPassword || !passwordForm.value.confirmPassword) {
    window.$message?.error('请完整填写旧密码和新密码');
    return;
  }
  if (passwordForm.value.newPassword !== passwordForm.value.confirmPassword) {
    window.$message?.error('两次输入的新密码不一致');
    return;
  }
  if (passwordForm.value.newPassword === passwordForm.value.oldPassword) {
    window.$message?.error('新密码不能与旧密码相同');
    return;
  }

  savingPassword.value = true;
  try {
    await changePassword({
      oldPassword: passwordForm.value.oldPassword,
      newPassword: passwordForm.value.newPassword
    });
    window.$message?.success('修改密码成功，请妥善保管新密码');
    authStore.userInfo.defaultPassword = false;
    passwordForm.value.oldPassword = '';
    passwordForm.value.newPassword = '';
    passwordForm.value.confirmPassword = '';
  } finally {
    savingPassword.value = false;
  }
};

const onRegisterSuccess = () => {
  userInfo.value.faceInfo = 1;
  flag.value = false;
};

const registerFaceInfo = () => {
  flag.value = true;
};
</script>

<template>
  <div class="min-h-500px flex-col-stretch gap-16px overflow-hidden lt-sm:overflow-auto">
    <AModal v-model:open="flag" style="width: 1000px" title="注册人脸信息" :footer="null">
      <RegisterFace :active="flag" @success="onRegisterSuccess" />
    </AModal>
    <ACard title="学生中心" :loading="loading">
      <!-- 学生信息展示 -->
      <ARow :gutter="16">
        <ACol v-if="userInfo" :span="24">
          <AForm :model="userInfo">
            <AFormItem label="学号">
              <AInput v-model:value="userInfo.userId" style="width: auto" disabled />
            </AFormItem>
            <AFormItem label="姓名">
              <AInput v-model:value="userInfo.userName" style="width: auto" disabled />
            </AFormItem>
            <AFormItem label="学院">
              <AInput v-model:value="userInfo.department" style="width: auto" disabled />
            </AFormItem>
            <AFormItem label="班级">
              <AInput v-model:value="userInfo.className" style="width: auto" disabled />
            </AFormItem>
            <AFormItem label="手机号">
              <AInput v-model:value="userInfo.phone" style="width: auto" />
            </AFormItem>
            <AFormItem label="电子邮件">
              <AInput v-model:value="userInfo.email" style="width: auto" />
            </AFormItem>
            <AFormItem label="角色">
              <AInput
                v-model:value="rolesMap[userInfo.roles[0] as keyof typeof rolesMap]"
                style="width: auto"
                disabled
              />
            </AFormItem>
            <AFormItem label="人脸信息">
              <template v-if="userInfo.faceInfo === 1">
                <label>人脸信息已注册</label>
              </template>
              <template v-else>
                <AButton @click="registerFaceInfo">注册人脸信息</AButton>
              </template>
            </AFormItem>
          </AForm>
        </ACol>
      </ARow>

      <div class="mt-8 flex gap-12px">
        <AButton type="primary" @click="saveUserInfo">保存</AButton>
        <AButton @click="showSecurityModal = true">安全设置</AButton>
      </div>
    </ACard>

    <AModal
      v-model:open="showSecurityModal"
      title="安全设置"
      :confirm-loading="savingPassword"
      ok-text="修改密码"
      cancel-text="关闭"
      @ok="savePassword"
    >
      <div class="mb-8px text-12px text-red-500" v-if="authStore.userInfo.defaultPassword">
        当前仍为默认密码，请尽快修改密码后再进行预约操作。
      </div>
      <AForm :model="passwordForm">
        <AFormItem label="旧密码">
          <AInputPassword v-model:value="passwordForm.oldPassword" />
        </AFormItem>
        <AFormItem label="新密码">
          <AInputPassword v-model:value="passwordForm.newPassword" />
        </AFormItem>
        <AFormItem label="确认新密码">
          <AInputPassword v-model:value="passwordForm.confirmPassword" />
        </AFormItem>
      </AForm>
    </AModal>

    <ACard title="安全设置" :loading="loading" v-if="false">
      <div class="mb-8px text-12px text-red-500" v-if="authStore.userInfo.defaultPassword">
        当前仍为默认密码，请尽快修改密码后再进行预约操作。
      </div>
      <AForm :model="passwordForm" style="max-width: 400px">
        <AFormItem label="旧密码">
          <AInputPassword v-model:value="passwordForm.oldPassword" />
        </AFormItem>
        <AFormItem label="新密码">
          <AInputPassword v-model:value="passwordForm.newPassword" />
        </AFormItem>
        <AFormItem label="确认新密码">
          <AInputPassword v-model:value="passwordForm.confirmPassword" />
        </AFormItem>
      </AForm>
      <AButton type="primary" :loading="savingPassword" @click="savePassword">修改密码</AButton>
    </ACard>
  </div>
</template>

<style scoped>
.a-button {
  margin-top: 10px;
}
</style>
