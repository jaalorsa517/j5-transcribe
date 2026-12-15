import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@domain': resolve(rootDir, 'src/backend/domain'),
      '@application': resolve(rootDir, 'src/backend/application'),
      '@infrastructure': resolve(rootDir, 'src/backend/infrastructure'),
      '@shared': resolve(rootDir, 'src/shared'),
      '@frontend': resolve(rootDir, 'src/frontend'),
    },
  },
  css: {
    preprocessorOptions: {
      scss: {
        additionalData: `
          @use "@frontend/styles/_vars.scss" as *;
          @use "@frontend/styles/_mixins.scss" as *;
        `,
      },
    },
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3500',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
  },
});
