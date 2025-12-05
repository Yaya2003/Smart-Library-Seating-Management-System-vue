<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useAuthStore } from '@/store/modules/auth';

defineOptions({ name: 'LoginCamera', inheritAttrs: false });

const videoElement = ref<HTMLVideoElement | null>(null);
const error = ref<string | null>(null);
const cameraActive = ref<boolean>(false);
const videoFilter = ref<string>('none');
const websocket = ref<WebSocket | null>(null);
const countdownActive = ref<boolean>(false);
const statusMsg = ref<string>('等待开启摄像头');
const statusType = ref<'info' | 'success' | 'error'>('info');
const initializing = ref<boolean>(false);
let countdownTimer: number | NodeJS.Timeout | null = null;
let awaitingResult = false;

const authStore = useAuthStore();

const wsUrl = (() => {
  const envUrl = import.meta.env.VITE_FACE_WS_URL;
  if (envUrl) return envUrl;
  const origin = window.location.origin;
  const protocol = origin.startsWith('https') ? 'wss' : 'ws';
  return `${origin.replace(/^https?/, protocol)}/proxy-face-ws/recognize`;
})();

const closeWebSocket = () => {
  if (websocket.value) {
    websocket.value.close();
    websocket.value = null;
  }
};

const setupWebSocket = () => {
  console.log('Login WS URL =', wsUrl);
  if (websocket.value) return;
  websocket.value = new WebSocket(wsUrl);
  websocket.value.onopen = () => {
    statusMsg.value = '请保持正脸，背景变色后自动识别';
    statusType.value = 'info';
  };
  websocket.value.onmessage = async event => {
    let data: any;
    try {
      data = JSON.parse(event.data as string);
    } catch (e) {
      console.error('WS JSON 解析失败:', e, event.data);
      statusMsg.value = '服务返回异常，请联系管理员查看人脸服务日志';
      statusType.value = 'error';
      awaitingResult = false;
      return;
    }

    if (data.code === 200) {
      statusMsg.value = '识别成功，正在登录';
      statusType.value = 'success';
      closeWebSocket();
      awaitingResult = false;
      stopCamera();
      await authStore.loginByUserId(data.data);
      window.$message?.success('登录成功');
    } else {
      statusMsg.value = data.msg || '未匹配到人脸，请重试';
      statusType.value = 'error';
      awaitingResult = false;
    }
  };

  websocket.value.onclose = () => {
    statusMsg.value = '连接已关闭';
  };
};

const captureFrameOnce = () => {
  if (awaitingResult) return;
  if (!videoElement.value || !websocket.value || websocket.value.readyState !== WebSocket.OPEN) return;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (ctx && videoElement.value.videoWidth && videoElement.value.videoHeight) {
    const targetWidth = 320;
    const scale = targetWidth / videoElement.value.videoWidth;
    canvas.width = targetWidth;
    canvas.height = Math.floor(videoElement.value.videoHeight * scale);
    ctx.drawImage(videoElement.value, 0, 0, canvas.width, canvas.height);

    const imageData = canvas.toDataURL('image/jpeg', 0.85);
    awaitingResult = true;
    statusMsg.value = '识别中...';
    websocket.value.send(imageData.split(',')[1]);
  }
};

const startCamera = async () => {
  if (cameraActive.value) return;

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: true
    });
    if (videoElement.value) {
      videoElement.value.srcObject = stream;
      cameraActive.value = true;
      countdownActive.value = true;
      statusMsg.value = '请正对摄像头，背景变色后自动识别';
      statusType.value = 'info';
      if (countdownTimer) clearTimeout(countdownTimer as number);
      countdownTimer = setTimeout(() => {
        countdownActive.value = false;
        captureFrameOnce();
      }, 3000);
    }
  } catch (err) {
    statusMsg.value = '无法开启摄像头，请检查浏览器权限';
    statusType.value = 'error';
    error.value = err instanceof Error ? err.message : String(err);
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
  closeWebSocket();
};

const startRecognition = async () => {
  if (initializing.value || cameraActive.value) return;
  initializing.value = true;
  setupWebSocket();
  await startCamera();
  initializing.value = false;
};

const restartRecognition = async () => {
  awaitingResult = false;
  stopCamera();
  await startRecognition();
};

onMounted(() => {
  startRecognition();
});

onBeforeUnmount(() => {
  if (videoElement.value && videoElement.value.srcObject) {
    const stream = videoElement.value.srcObject as MediaStream;
    const tracks = stream.getTracks();
    tracks.forEach(track => track.stop());
  }
  if (countdownTimer) {
    clearTimeout(countdownTimer as number);
    countdownTimer = null;
  }
  closeWebSocket();
});
</script>

<template>
  <div class="camera-wrapper" :class="$attrs.class">
    <div class="camera-container" :class="{ pulse: countdownActive }">
      <video ref="videoElement" class="video" autoplay playsinline muted :style="{ filter: videoFilter }"></video>
      <div v-if="statusMsg" class="error-message">{{ statusMsg }}</div>
    </div>
    <div class="action-row">
      <AButton type="primary" size="large" shape="round" :loading="authStore.loginLoading" @click="restartRecognition">
        {{ cameraActive ? '重新识别' : '重新开启摄像头' }}
      </AButton>
    </div>
  </div>
</template>

<style scoped>
.camera-wrapper {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
}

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

.camera-container.pulse {
  animation: pulse-bg 1s infinite alternate;
}

.action-row {
  margin-top: 50px;
}

@keyframes pulse-bg {
  from {
    box-shadow: 0 0 0 0 rgba(64, 150, 255, 0.4);
  }
  to {
    box-shadow: 0 0 20px 6px rgba(64, 150, 255, 0.2);
  }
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
</style>
