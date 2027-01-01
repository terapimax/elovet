import { serve } from '@hono/node-server';
import { app } from './app.ts';
import { pool, root } from './db.ts';
import { env } from './env.ts';
import { tick } from './jobs.ts';

const me = await root.one<{ unsafe: boolean }>('select rolsuper or rolbypassrls as unsafe from pg_roles where rolname = current_user');
if (me?.unsafe) throw new Error('DATABASE_URL usa um papel que ignora o isolamento entre clínicas. Use o papel criado por "npm run migrate".');
const server = serve({ fetch: app.fetch, port: env.PORT }, (i) => console.log(`API em http://localhost:${i.port}`));
let busy = false;
const beat = async () => { if (busy) return; busy = true; try { await tick(); } catch (e) { console.error('rotina', e); } finally { busy = false; } };
await beat();
const timer = setInterval(beat, 60_000);
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { clearInterval(timer); server.close(() => pool.end().then(() => process.exit(0))); });
