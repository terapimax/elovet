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
    await (await (ready ??= start()))(req, res);
  } catch (e) {
    ready = undefined; // A próxima requisição tenta de novo.
    const linked = !!process.env.MIGRATION_DATABASE_URL;
    console.error('API indisponível:', linked ? (e as Error).message : 'nenhum banco conectado a este projeto');
    if (res.headersSent) return void res.end();
    res.writeHead(503, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(linked
      ? { error: 'O banco de dados está conectado, mas não respondeu. Tente de novo em instantes.', code: 'banco_falhou' }
      : { error: 'Falta conectar o banco de dados a esta publicação.', code: 'sem_banco' }));
  }
}
