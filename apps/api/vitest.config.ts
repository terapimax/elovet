import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { globalSetup: './test/setup.ts', fileParallelism: false, testTimeout: 20000, env: {
  NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://elovet_app:elovet_dev@127.0.0.1:54329/elovet_test', PUBLIC_URL: 'http://teste.local', SMTP_URL: '' } } });
