import { defineConfig } from 'vite';
import { resolve } from 'path';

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
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        game: resolve(__dirname, 'game.html'),
      },
    },
  },
});
