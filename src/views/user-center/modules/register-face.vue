<script lang="ts" setup>
import { onBeforeUnmount, ref, watch } from 'vue';
import { useAuthStore } from '@/store/modules/auth';
import { addFaceInfo, registerFaceInfo } from '@/service/api';

const props = defineProps<{ active?: boolean }>();
const emit = defineEmits<{
  (e: 'success'): void;
}>();

const videoElement = ref<HTMLVideoElement | null>(null);
const cameraActive = ref(false);
const statusMsg = ref('等待开启摄像头');
const statusType = ref<'info' | 'success' | 'error'>('info');
const submitting = ref(false);
const countdownActive = ref(false);
let countdownTimer: number | NodeJS.Timeout | null = null;

const authStore = useAuthStore();

type FaceRecognitionWsResponse = {
  code: number;
  msg?: string;
  data?: number | null;
  score?: number | null;
};

type FaceCheckResult =
  | { status: 'ok' }
  | { status: 'self'; message: string }
  | { status: 'other'; matchedUserId: number; message: string };

const FACE_WS_TIMEOUT = 8000;

const getFaceWsUrl = () => {
  const env = import.meta.env as Record<string, string | undefined>;
  if (env.VITE_FACE_WS_URL) {
    return env.VITE_FACE_WS_URL;
  }
  if (typeof window === 'undefined') {
    return '';
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/proxy-face-ws/recognize`;
};

const recognizeFace = (imageData: string): Promise<FaceRecognitionWsResponse> => {
  const url = getFaceWsUrl();
  if (!url) {
    return Promise.reject(new Error('face recognition websocket url is not available'));
  }

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timeout = window.setTimeout(() => {
      finalize(new Error('face recognition timed out'), true);
    }, FACE_WS_TIMEOUT);
    let settled = false;

    const finalize = (payload: FaceRecognitionWsResponse | unknown, isError = false) => {
      if (settled) {
        return;
      }
      settled = true;
      window.clearTimeout(timeout);
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
      if (isError) {
        reject(payload);
      } else {
        resolve(payload as FaceRecognitionWsResponse);
      }
    };

    ws.addEventListener('open', () => {
      ws.send(imageData);
    });
    ws.addEventListener('message', event => {
      try {
        const payload = JSON.parse(event.data) as FaceRecognitionWsResponse;
        finalize(payload);
      } catch (err) {
        finalize(err, true);
      }
    });
    ws.addEventListener('error', event => {
      finalize(event, true);
    });
    ws.addEventListener('close', () => {
      finalize(new Error('websocket closed before response'), true);
    });
  });
};

const checkFaceExistence = async (imageData: string, userId: number): Promise<FaceCheckResult> => {
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') {
    return { status: 'ok' };
  }

  try {
    const response = await recognizeFace(imageData);
    const matchedUserId = typeof response.data === 'number' ? response.data : null;
    if (response.code === 200 && matchedUserId !== null) {
      const message = response.msg || '该人脸已注册';
      if (matchedUserId === userId) {
        return { status: 'self', message };
      }
      return { status: 'other', matchedUserId, message };
    }
  } catch {
    return { status: 'ok' };
  }

  return { status: 'ok' };
};

const setStatus = (msg: string, type: 'info' | 'success' | 'error' = 'info') => {
  statusMsg.value = msg;
  statusType.value = type;
};

const stopCamera = () => {
  if (videoElement.value && videoElement.value.srcObject) {
    const stream = videoElement.value.srcObject as MediaStream;
    stream.getTracks().forEach(track => track.stop());
  }
  cameraActive.value = false;
  countdownActive.value = false;
  if (countdownTimer) {
    clearTimeout(countdownTimer as number);
    countdownTimer = null;
  }
};

const startCamera = async () => {
  if (cameraActive.value || submitting.value) return;

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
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
    stopCamera();
  }
};

const captureAndSendFrame = async () => {
  if (!videoElement.value || submitting.value) return;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  if (!ctx || !videoElement.value.videoWidth || !videoElement.value.videoHeight) return;

  // 压缩图片
  const targetWidth = 320;
  const scale = targetWidth / videoElement.value.videoWidth;
  canvas.width = targetWidth;
  canvas.height = Math.floor(videoElement.value.videoHeight * scale);
  ctx.drawImage(videoElement.value, 0, 0, canvas.width, canvas.height);

  const imgFull = canvas.toDataURL('image/jpeg', 0.85);
  const base64 = imgFull.split(',')[1];
  const userId = Number(authStore.userInfo.userId);

  submitting.value = true;
  setStatus('正在识别，请稍候...', 'info');

  /** --------------------------------------------------
   * ① 先识别（使用纯 base64，而不是 imgFull）
   * -------------------------------------------------- */
  let faceResult: FaceCheckResult = { status: 'ok' };
  try {
    faceResult = await checkFaceExistence(base64, userId); // ★ 修改点
  } catch (_) {
    faceResult = { status: 'ok' };
  }

  // 已是当前用户的脸 → 不允许重复注册
  if (faceResult.status === 'self') {
    window.$message?.success('该人脸已注册');
    setStatus('该人脸已注册', 'success');
    stopCamera();
    submitting.value = false;
    emit('success');
    return;
  }

  // 是其他用户的脸 → 禁止注册
  if (faceResult.status === 'other') {
    window.$message?.error('该人脸已被其他用户使用');
    setStatus('该人脸已被其他用户使用', 'error');
    stopCamera();
    submitting.value = false;
    return;
  }

  /** --------------------------------------------------
   * ② 没识别到 → 执行注册逻辑（仍使用纯 base64）
   * -------------------------------------------------- */
  setStatus('未识别到人脸，正在注册...', 'info');

  let registerOk = false;

  try {
    const res = await registerFaceInfo({ userId, file: base64 });

    registerOk = !!(
      res?.code === 200 ||
      res?.data === true ||
      res?.data === 'true' ||
      res?.data === 1
    );

    if (!registerOk) {
      window.$message?.error(res?.message || res?.msg || '注册失败');
      setStatus(res?.message || res?.msg || '注册失败', 'error');
      stopCamera();
      submitting.value = false;
      return;
    }

  } catch (e: any) {
    window.$message?.error('注册失败，请重试');
    setStatus('注册失败，请重试', 'error');
    stopCamera();
    submitting.value = false;
    return;
  }

  /** --------------------------------------------------
   * ③ 注册成功 → addFaceInfo
   * -------------------------------------------------- */
  /** --------------------------------------------------
   * ③ 注册成功 → addFaceInfo
   * -------------------------------------------------- */
  const addRes = await addFaceInfo();

  const addOk =
    addRes?.code === 200 ||
    addRes?.data === true ||
    addRes?.data === 'true' ||
    addRes?.data === 1;

  if (!addOk) {
    window.$message?.error(addRes?.message || '同步人脸信息失败');
    setStatus(addRes?.message || '同步人脸信息失败', 'error');
    stopCamera();
    submitting.value = false;
    return;
  }

  window.$message?.success('注册成功');
  setStatus('注册成功', 'success');
  stopCamera();
  submitting.value = false;
  emit('success');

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
    <video ref="videoElement" class="video" autoplay playsinline muted></video>
    <div class="status" :class="statusType">{{ statusMsg }}</div>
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
