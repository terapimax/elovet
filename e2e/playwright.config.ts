import { defineConfig } from '@playwright/test';
// Usa o banco elovet_e2e, recriado a cada execução, e os pacotes gerados por "npm run build".
const owner = 'postgres://elovet_owner@127.0.0.1:54329/elovet_e2e';
export default defineConfig({
  testDir: '.', timeout: 60_000, workers: 1, reporter: 'list', outputDir: '../test-results',
  use: { baseURL: 'http://localhost:4100', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', screenshot: 'only-on-failure', launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined } },
  webServer: { command: 'node server.mjs', url: 'http://localhost:4100/api/saude', reuseExistingServer: false, env: { MIGRATION_DATABASE_URL: owner, DATABASE_URL: 'postgres://elovet_app:elovet_dev@127.0.0.1:54329/elovet_e2e', PUBLIC_URL: 'http://localhost:4100', PORT: '4100' } },
});
