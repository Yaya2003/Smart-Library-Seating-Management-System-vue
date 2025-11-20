<script lang="ts" setup>
import { ref } from 'vue';
import { useAuthStore } from '@/store/modules/auth';
import { addFaceInfo, registerFaceInfo } from '@/service/api';

const videoElement = ref<HTMLVideoElement | null>(null);
const cameraActive = ref<boolean>(false);
const videoFilter = ref<string>('none');

const authStore = useAuthStore();

const startCamera = async () => {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: true // 请求视频流
  });
  if (videoElement.value) {
    videoElement.value.srcObject = stream;
    cameraActive.value = true;
  }
};

const captureAndSendFrame = async () => {
  if (!videoElement.value) return;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (ctx && videoElement.value.videoWidth && videoElement.value.videoHeight) {
    // 设置canvas的尺寸为视频的尺寸
    canvas.width = videoElement.value.videoWidth;
    canvas.height = videoElement.value.videoHeight;

    // 将视频帧绘制到canvas上
    ctx.drawImage(videoElement.value, 0, 0, canvas.width, canvas.height);

    // 将canvas内容转换为图片数据（Base64）
    const imageData = canvas.toDataURL('image/jpeg'); // 图片格式为JPEG，质量为0.8

    const userId = Number(authStore.userInfo.userId);
    await registerFaceInfo({ userId, file: imageData.split(',')[1] });
    await addFaceInfo();
    window.$message?.success('注册人脸信息成功');
  }
};

// 停止摄像头
const stopCamera = () => {
  if (videoElement.value && videoElement.value.srcObject) {
    const stream = videoElement.value.srcObject as MediaStream;
    const tracks = stream.getTracks();
    tracks.forEach(track => track.stop());
    cameraActive.value = false;
  }
  captureAndSendFrame(); // 捕获并发送当前图像
};

// 切换摄像头状态
const toggleCamera = () => {
  if (cameraActive.value) {
    stopCamera();
  } else {
    startCamera();
  }
};
</script>

<template>
  <div class="camera-container">
    <video ref="videoElement" class="video" autoplay playsinline muted :style="{ filter: videoFilter }"></video>
  </div>
  <div style="margin-top: 50px">
    <AButton type="primary" size="large" shape="round" :loading="authStore.loginLoading" @click="toggleCamera">
      {{ cameraActive ? '关闭摄像头' : '打开摄像头' }}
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
  margin: 0 auto; /* 将视频居中 */
  object-fit: cover;
  border-radius: 150px;
  border:
    2px solid,
    #646cff; /* 设置视频边框 */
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
</style>
