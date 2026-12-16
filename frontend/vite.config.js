import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
import {localBackendProxy} from './devProxy.js';

export default defineConfig({
  base: './',
  plugins: [react()],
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
