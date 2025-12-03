import process from 'node:process';
import { URL, fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import { setupVitePlugins } from './build/plugins';
import { createViteProxy, getBuildTime } from './build/config';

function resolveHttpsOption(viteEnv: Env.ImportMeta) {
  if (viteEnv.VITE_DEV_HTTPS !== 'Y') return false;

  const keyPath = viteEnv.VITE_DEV_HTTPS_KEY ? path.resolve(process.cwd(), viteEnv.VITE_DEV_HTTPS_KEY) : '';
  const certPath = viteEnv.VITE_DEV_HTTPS_CERT ? path.resolve(process.cwd(), viteEnv.VITE_DEV_HTTPS_CERT) : '';

  if (keyPath && certPath && fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    return {
      key: fs.readFileSync(keyPath),
      cert: fs.readFileSync(certPath)
    };
  }

  // Fallback to Vite self-signed certs when no custom cert is provided.
  return true;
}

export default defineConfig(configEnv => {
  const viteEnv = loadEnv(configEnv.mode, process.cwd()) as unknown as Env.ImportMeta;

  const buildTime = getBuildTime();

  const enableProxy = configEnv.command === 'serve' && !configEnv.isPreview;
  const enableHttps = resolveHttpsOption(viteEnv);

  const faceWsProxy = {
    '/proxy-face-ws': {
      target: viteEnv.VITE_FACE_WS_TARGET || 'http://127.0.0.1:8000',
      changeOrigin: true,
      ws: true,
      rewrite: p => p.replace(/^\/proxy-face-ws/, '/ws')
    }
  };

  const faceApiProxy = {
    '/proxy-face-api': {
      target: viteEnv.VITE_FACE_API_TARGET || 'http://127.0.0.1:8000',
      changeOrigin: true,
      rewrite: p => p.replace(/^\/proxy-face-api/, '')
    }
  };

  const mergedProxy = (() => {
    const baseProxy = createViteProxy(viteEnv, enableProxy);
    return baseProxy ? { ...baseProxy, ...faceWsProxy, ...faceApiProxy } : { ...faceWsProxy, ...faceApiProxy };
  })();

  return {
    base: viteEnv.VITE_BASE_URL,
    resolve: {
      alias: {
        '~': fileURLToPath(new URL('./', import.meta.url)),
        '@': fileURLToPath(new URL('./src', import.meta.url))
      }
    },
    css: {
      preprocessorOptions: {
        scss: {
          api: 'modern-compiler',
          additionalData: `@use "@/styles/scss/global.scss" as *;`
        }
      }
    },
    plugins: setupVitePlugins(viteEnv, buildTime),
    define: {
      BUILD_TIME: JSON.stringify(buildTime)
    },
    server: {
      host: '0.0.0.0',
      port: 9527,
      open: true,
      https: enableHttps,
      proxy: mergedProxy
    },
    preview: {
      port: 9725
    },
    build: {
      reportCompressedSize: false,
      sourcemap: viteEnv.VITE_SOURCE_MAP === 'Y',
      commonjsOptions: {
        ignoreTryCatch: false
      }
    }
  };
});
