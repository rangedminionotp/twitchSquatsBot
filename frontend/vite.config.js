import {readFileSync} from 'node:fs';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
import {localBackendProxy} from './devProxy.js';

export default defineConfig({
  base: './',
  plugins: [react(), {
    name: 'pose-runtime',
    generateBundle() {
      // MediaPipe selects the SIMD or baseline loader at runtime.
      for (const variant of ['', '_nosimd']) {
        for (const extension of ['js', 'wasm']) {
          const name = `vision_wasm${variant}_internal.${extension}`;
          const file = new URL(`./node_modules/@mediapipe/tasks-vision/wasm/${name}`, import.meta.url);
          this.emitFile({type:'asset', fileName:`vision/${name}`, source:readFileSync(file)});
        }
      }
    },
  }],
  server: {
    host: '127.0.0.1',
    fs: {allow: ['.', '../static'].map(path => fileURLToPath(new URL(path, import.meta.url)))},
    proxy: localBackendProxy(process.env.SQUAT_DEV_BACKEND || 'http://127.0.0.1:8080'),
  },
  build: {
    rollupOptions: {
      input: 'src/main.jsx',
      output: {entryFileNames: 'app.js', chunkFileNames: 'chunks/[name]-[hash].js'},
    },
  },
});
