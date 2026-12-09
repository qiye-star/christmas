/// <reference types="vitest/config" />
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const cwd =
    (globalThis as { process?: { cwd?: () => string; env?: Record<string, string | undefined> } })
      .process?.cwd?.() ?? '.';
  const env = loadEnv(mode, cwd, '');
  const procEnv =
    (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

  const recipientName = (
    env.RECIPIENT_NAME ||
    env.VITE_RECIPIENT_NAME ||
    procEnv.RECIPIENT_NAME ||
    '星境旅人'
  ).trim();
  const senderName = (
    env.SENDER_NAME ||
    env.VITE_SENDER_NAME ||
    procEnv.SENDER_NAME ||
    '星境守灯人'
  ).trim();

  return {
    plugins: [react()],
    define: {
      __APP_RECIPIENT_NAME__: JSON.stringify(recipientName),
      __APP_SENDER_NAME__: JSON.stringify(senderName),
    },
    server: {
      host: '0.0.0.0',
      port: 5173,
      allowedHosts: ['a.sunliang.cyou'],
      proxy: {
        '/api': {
          target: env.VITE_BACKEND_URL || procEnv.VITE_BACKEND_URL || 'http://127.0.0.1:8000',
          changeOrigin: true,
        },
      },
    },
    build: {
      target: 'es2020',
      sourcemap: false,
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      restoreMocks: true,
    },
  };
});
