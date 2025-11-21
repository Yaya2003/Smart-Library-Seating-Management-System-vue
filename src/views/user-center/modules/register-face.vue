<script lang="ts" setup>
import { onBeforeUnmount, ref, watch } from 'vue';
import { useAuthStore } from '@/store/modules/auth';
import { addFaceInfo, registerFaceInfo } from '@/service/api';

const props = defineProps<{ active?: boolean }>();
const emit = defineEmits<{
  (e: 'success'): void;
}>();

const videoElement = ref<HTMLVideoElement | null>(null);
const cameraActive = ref<boolean>(false);
const videoFilter = ref<string>('none');
const statusMsg = ref<string>('等待开启摄像头');
const statusType = ref<'info' | 'success' | 'error'>('info');
const submitting = ref<boolean>(false);
const countdownActive = ref<boolean>(false);
let countdownTimer: number | NodeJS.Timeout | null = null;

const authStore = useAuthStore();

const setStatus = (msg: string, type: 'info' | 'success' | 'error' = 'info') => {
  statusMsg.value = msg;
  statusType.value = type;
};

const startCamera = async () => {
  if (cameraActive.value || submitting.value) return;

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: true
    });
    if (videoElement.value) {
      videoElement.value.srcObject = stream;
      cameraActive.value = true;
      setStatus('摄像头已开启，请正对摄像头', 'info');
      countdownActive.value = true;
      if (countdownTimer) clearTimeout(countdownTimer as number);
      countdownTimer = setTimeout(() => {
        countdownActive.value = false;
        captureAndSendFrame();
      }, 3000);
    }
  } catch (err) {
    setStatus('无法开启摄像头，请检查浏览器权限', 'error');
  }
};

const captureAndSendFrame = async () => {
  if (!videoElement.value || submitting.value) return;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (ctx && videoElement.value.videoWidth && videoElement.value.videoHeight) {
    const targetWidth = 320;
    const scale = targetWidth / videoElement.value.videoWidth;
    canvas.width = targetWidth;
    canvas.height = Math.floor(videoElement.value.videoHeight * scale);

    ctx.drawImage(videoElement.value, 0, 0, canvas.width, canvas.height);

    const imageData = canvas.toDataURL('image/jpeg', 0.85);

    const userId = Number(authStore.userInfo.userId);
    submitting.value = true;
    setStatus('正在注册，请稍候...', 'info');
    try {
      await registerFaceInfo({ userId, file: imageData.split(',')[1] });
      await addFaceInfo();
      setStatus('注册人脸信息成功，即将关闭', 'success');
      window.$message?.success('注册人脸信息成功');
      stopCamera();
      emit('success');
    } catch (e) {
      setStatus('注册失败，请重试', 'error');
      throw e;
    } finally {
      submitting.value = false;
    }
  }
};

const stopCamera = () => {
  if (videoElement.value && videoElement.value.srcObject) {
    const stream = videoElement.value.srcObject as MediaStream;
    const tracks = stream.getTracks();
    tracks.forEach(track => track.stop());
    cameraActive.value = false;
  }
  countdownActive.value = false;
  if (countdownTimer) {
    clearTimeout(countdownTimer as number);
    countdownTimer = null;
  }
};

const restartCapture = async () => {
  stopCamera();
  await startCamera();
};

watch(
  () => props.active,
  active => {
    if (active) {
      startCamera();
    } else {
      stopCamera();
    }
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  stopCamera();
});
</script>

<template>
  <div class="camera-container" :class="{ pulse: countdownActive }">
    <video ref="videoElement" class="video" autoplay playsinline muted :style="{ filter: videoFilter }"></video>
    <div class="status" :class="statusType">{{ statusMsg }}</div>
  </div>
  <div style="margin-top: 50px">
    <AButton type="primary" size="large" shape="round" :loading="submitting || authStore.loginLoading" @click="restartCapture">
      {{ cameraActive ? '重新识别人脸' : '重新开启摄像头' }}
    </AButton>
  </div>
</template>

<style scoped>
.camera-container {
  position: relative;
  margin-top: 20px;
  width: 100%;
  height: 100%;
}

.video {
  width: 300px;
  height: 300px;
  display: block;
  margin: 0 auto;
  object-fit: cover;
  border-radius: 150px;
  border:
    2px solid,
    #646cff;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.3);
}

.error-message {
  color: red;
  text-align: center;
  margin-top: 10px;
}

button {
  position: absolute;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  padding: 10px 20px;
  background-color: #007bff;
  color: white;
  border: none;
  border-radius: 5px;
  cursor: pointer;
}

button:hover {
  background-color: #0056b3;
}

.status {
  text-align: center;
  margin-top: 12px;
  color: #1677ff;
}

.status.success {
  color: #52c41a;
}

.status.error {
  color: #ff4d4f;
}

.camera-container.pulse {
  animation: pulse-bg 1s infinite alternate;
}

@keyframes pulse-bg {
  from {
    box-shadow: 0 0 0 0 rgba(64, 150, 255, 0.4);
  }
  to {
    box-shadow: 0 0 20px 6px rgba(64, 150, 255, 0.2);
  }
}
</style>
