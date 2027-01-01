import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(file)) process.loadEnvFile(file);

const need = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`Variável ${k} não definida. Copie .env.example para .env.`);
  return v;
};
export const env = {
  get DATABASE_URL() { return need('DATABASE_URL'); },
  get MIGRATION_DATABASE_URL() { return need('MIGRATION_DATABASE_URL'); },
  get PUBLIC_URL() { return (process.env.PUBLIC_URL ?? 'http://localhost:4000').replace(/\/$/, ''); },
  PORT: Number(process.env.PORT ?? 4000),
  SMTP_URL: process.env.SMTP_URL || '',
  MAIL_FROM: process.env.MAIL_FROM || '',
  ALLOWED_ORIGINS: (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  TRUST_PROXY: process.env.TRUST_PROXY === '1',
};
