// Entrada da API na Vercel. Localmente e em servidor próprio, a entrada é server.ts.
import { getRequestListener } from '@hono/node-server';
import { attachDatabasePool, waitUntil } from '@vercel/functions';
import type { IncomingMessage, ServerResponse } from 'node:http';
import './env.ts';

async function start() {
  const [{ app }, { assertRestrictedRole, pool }, { tick }] = await Promise.all([import('./app.ts'), import('./db.ts'), import('./jobs.ts')]);
  await assertRestrictedRole();
  attachDatabasePool(pool);
  const listener = getRequestListener(app.fetch);
  let last = 0;
  return (req: IncomingMessage, res: ServerResponse) => {
    // Não há processo sempre ligado: o próprio uso do sistema dispara a rotina, no máximo uma vez por minuto.
    if (Date.now() - last > 60_000) { last = Date.now(); waitUntil(tick().catch((e) => console.error('rotina', e))); }
    return listener(req, res);
  };
}
let ready: ReturnType<typeof start> | undefined;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    if (!process.env.MIGRATION_DATABASE_URL) throw new Error('nenhum banco conectado a este projeto');
    await (await (ready ??= start()))(req, res);
  } catch (e) {
    ready = undefined; // A próxima requisição tenta de novo.
    console.error('API indisponível:', (e as Error).message);
    if (res.headersSent) return void res.end();
    res.writeHead(503, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ error: 'O sistema ainda não está ligado ao banco de dados. Tente de novo em instantes.', code: 'banco' }));
  }
}
