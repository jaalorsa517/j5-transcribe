import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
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
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/backend/domain/**/*.ts', 'src/backend/application/**/*.ts'],
    },
  },
});
