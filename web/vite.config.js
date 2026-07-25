import { defineConfig } from 'vite';

// 家庭本地场景：dev server 绑定 localhost，端口固定便于预览。
export default defineConfig({
  root: '.',
  server: {
    host: 'localhost',
    port: 5273,
    open: false,
  },
  build: {
    outDir: 'dist',
    target: 'es2020',
  },
});
