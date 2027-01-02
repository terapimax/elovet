import { createHmac } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(file)) process.loadEnvFile(file);

const need = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`Variável ${k} não definida. Copie .env.example para .env.`);
  return v;
};
/** Na Vercel, a integração com o banco (Neon) informa só o dono dele. Daqui saem os dois endereços que a API usa. */
export const onVercel = !!process.env.VERCEL;
if (onVercel) {
  const named = (suffix: string) => process.env[Object.keys(process.env).find((k) => k.endsWith(suffix)) ?? ''];
  const owner = named('DATABASE_URL_UNPOOLED') ?? named('POSTGRES_URL_NON_POOLING');
  const pooled = process.env.DATABASE_URL ?? named('_DATABASE_URL') ?? owner;
  if (owner && pooled && !process.env.MIGRATION_DATABASE_URL) {
    const app = new URL(pooled);
    // A senha do papel restrito deriva da senha do dono, para não exigir outra variável.
    app.password = `Ev1_${createHmac('sha256', decodeURIComponent(new URL(owner).password)).update('elovet_app').digest('base64url')}`;
    app.username = 'elovet_app';
    process.env.MIGRATION_DATABASE_URL = owner;
    process.env.DATABASE_URL = app.href;
  }
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (host) process.env.PUBLIC_URL ??= `https://${host}`;
  // A Vercel sobrescreve X-Forwarded-For com o endereço real do visitante.
  process.env.TRUST_PROXY ??= '1';
}

export const env = {
  get DATABASE_URL() { return need('DATABASE_URL'); },
  get MIGRATION_DATABASE_URL() { return need('MIGRATION_DATABASE_URL'); },
  get PUBLIC_URL() { return (process.env.PUBLIC_URL ?? 'http://localhost:4000').replace(/\/$/, ''); },
  /** Demonstração sem banco hospedado: quem chega sem sessão entra com a conta fictícia. Ligada só por vercel.ts. */
  get DEMO() { return process.env.ELOVET_DEMO === '1'; },
  get DB_POOL_MAX() { return Number(process.env.DB_POOL_MAX ?? 10); },
  PORT: Number(process.env.PORT ?? 4000),
  SMTP_URL: process.env.SMTP_URL || '',
  MAIL_FROM: process.env.MAIL_FROM || '',
  ALLOWED_ORIGINS: (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  /** A Vercel recusa requisições acima de 4,5 MB. */
  MAX_UPLOAD_MB: onVercel ? 4 : 8,
  TRUST_PROXY: process.env.TRUST_PROXY === '1',
};
