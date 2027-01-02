import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { root } from './db.ts';
import { env } from './env.ts';
import { Fail } from './http.ts';
import { auth } from './routes/auth.ts';
import { clinic } from './routes/clinic.ts';
import { pub } from './routes/public.ts';
import { tutor } from './routes/tutor.ts';

export const app = new Hono();
app.use(secureHeaders({
  contentSecurityPolicy: { defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], styleSrc: ["'self'", "'unsafe-inline'"], scriptSrc: ["'self'"], fontSrc: ["'self'", 'data:'], connectSrc: ["'self'"], frameAncestors: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"] },
  referrerPolicy: 'same-origin',
}));
app.use('/api/*', cors({ origin: (o) => (env.ALLOWED_ORIGINS.includes(o) ? o : null), allowHeaders: ['content-type', 'authorization', 'x-elovet'], allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'] }));
app.use('/api/*', bodyLimit({ maxSize: (env.MAX_UPLOAD_MB + 1) * 1024 * 1024, onError: (c) => c.json({ error: `O arquivo passa de ${env.MAX_UPLOAD_MB} MB. Envie uma versão menor.`, code: 'tamanho' }, 413) }));
// Um site externo não consegue enviar este cabeçalho sem passar pelo CORS, o que barra CSRF.
app.use('/api/*', async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && !c.req.header('x-elovet')) throw new Fail(403, 'Origem da requisição não reconhecida.', 'origem');
  await next();
  if (!c.res.headers.has('cache-control')) c.res.headers.set('cache-control', 'no-store');
});
app.get('/api/saude', async (c) => { await root.one('select 1'); return c.json({ ok: true }); });
app.route('/api/auth', auth);
app.route('/api/publico', pub);
app.route('/api/clinica', clinic);
app.route('/api/tutor', tutor);
app.all('/api/*', () => { throw new Fail(404, 'Endereço não encontrado.'); });

const PG: Record<string, [number, string]> = {
  '23P01': [409, 'Este horário acabou de ser ocupado. Escolha outro.'], '23503': [422, 'Um dos itens escolhidos não existe mais.'], '23514': [422, 'Confira os valores informados.'],
  P0403: [409, 'Prontuário finalizado não pode ser alterado.'], '42501': [403, 'Você não tem acesso a este registro.'], '22008': [422, 'Informe uma data válida.'],
};
const UNIQUE: Record<string, string> = {
  pets_microchip: 'Já existe um paciente com este microchip.', one_pet_per_bed: 'Este leito já está ocupado.', one_active_stay: 'Este paciente já está internado.',
};
app.onError((e: any, c) => {
  if (e instanceof Fail) return c.json({ error: e.message, code: e.code }, e.status as any);
  if (e.code === '23505') return c.json({ error: UNIQUE[e.constraint] ?? 'Este registro já existe.', code: 'duplicado' }, 409);
  const m = PG[e.code];
  if (m) return c.json({ error: m[1], code: 'dados' }, m[0] as any);
  console.error(c.req.method, c.req.path, e);
  return c.json({ error: 'Algo deu errado do nosso lado. Tente de novo em instantes.', code: 'interno' }, 500);
});

// Em produção a API também entrega o painel (/) e o app do tutor (/app).
const dist = (a: string) => fileURLToPath(new URL(`../../${a}/dist`, import.meta.url));
for (const [base, dir] of [['/app', dist('tutor')], ['', dist('clinica')]] as const) {
  if (!existsSync(`${dir}/index.html`)) continue;
  const html = readFileSync(`${dir}/index.html`, 'utf8');
  app.use(`${base}/assets/*`, serveStatic({ root: dir, rewriteRequestPath: (p) => p.slice(base.length), onFound: (_, c) => c.header('cache-control', 'public, max-age=31536000, immutable') }));
  app.use(`${base}/*`, serveStatic({ root: dir, rewriteRequestPath: (p) => (p === `${base}/` || p === base ? '/__spa' : p.slice(base.length)) }));
  app.get(`${base || ''}/*`, (c) => c.html(html, 200, { 'cache-control': 'no-cache' }));
  if (base) app.get(base, (c) => c.html(html, 200, { 'cache-control': 'no-cache' }));
}
