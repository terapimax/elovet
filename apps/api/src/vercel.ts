// Entrada da API na Vercel. Localmente e em servidor próprio, a entrada é server.ts.
import { getRequestListener } from '@hono/node-server';
import { attachDatabasePool, waitUntil } from '@vercel/functions';
import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import './env.ts';

// Gravados por scripts/vercel-build.mjs quando o projeto ainda não tem banco conectado.
const file = (name: string) => new URL(name, import.meta.url);
const linked = () => !!process.env.MIGRATION_DATABASE_URL;

async function start() {
  const newDay = !linked() && existsSync(file('./demo.json'))
    ? await (await import('./demo.ts')).startDemo(new Uint8Array(readFileSync(file('./demo.tar.gz'))), JSON.parse(readFileSync(file('./demo.json'), 'utf8')).day)
    : undefined;
  const [{ app }, { assertRestrictedRole, pool }, { tick }] = await Promise.all([import('./app.ts'), import('./db.ts'), import('./jobs.ts')]);
  await assertRestrictedRole();
  if (linked()) attachDatabasePool(pool);
  const listener = getRequestListener(app.fetch);
  let last = 0;
  return async (req: IncomingMessage, res: ServerResponse) => {
    await newDay?.();
    // Não há processo sempre ligado: o próprio uso do sistema dispara a rotina, no máximo uma vez por minuto.
    if (Date.now() - last > 60_000) { last = Date.now(); waitUntil(tick().catch((e) => console.error('rotina', e))); }
    return listener(req, res);
  };
}
let ready: ReturnType<typeof start> | undefined;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    await (await (ready ??= start()))(req, res);
  } catch (e) {
    ready = undefined; // A próxima requisição tenta de novo.
    console.error('API indisponível:', (e as Error).message);
    if (res.headersSent) return void res.end();
    res.writeHead(503, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(linked()
      ? { error: 'O banco de dados está conectado, mas não respondeu. Tente de novo em instantes.', code: 'banco_falhou' }
      : { error: 'Falta conectar o banco de dados a esta publicação.', code: 'sem_banco' }));
  }
}
