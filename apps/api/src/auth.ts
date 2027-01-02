import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { getConnInfo } from '@hono/node-server/conninfo';
import { root, type Db } from './db.ts';
import { env } from './env.ts';
import { Fail, type Env, type Session, type Staff } from './http.ts';

const scrypt = (pw: string, salt: Buffer, len: number, o: ScryptOptions) =>
  new Promise<Buffer>((ok, no) => scryptCb(pw.normalize('NFKC'), salt, len, o, (e, k) => (e ? no(e) : ok(k))));
// Testes usam custo menor; o parâmetro fica gravado no próprio hash.
const COST = process.env.NODE_ENV === 'test' ? 1024 : 65536;
export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 32, { N: COST, r: 8, p: 1, maxmem: 256 * COST * 8 });
  return `scrypt$${COST}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}
export async function verifyPassword(pw: string, stored: string) {
  const [, n, salt, key] = stored.split('$');
  const want = Buffer.from(key!, 'base64url');
  const got = await scrypt(pw, Buffer.from(salt!, 'base64url'), want.length, { N: Number(n), r: 8, p: 1, maxmem: 256 * Number(n) * 8 });
  return timingSafeEqual(got, want);
}
let dummy: Promise<string> | undefined;
/** Gasta o mesmo tempo quando a conta não existe, para não revelar quais e-mails têm cadastro. */
export const dummyVerify = async (pw: string) => { await verifyPassword(pw, await (dummy ??= hashPassword('x'))); return false; };

export const newToken = () => randomBytes(32).toString('base64url');
export const tokenHash = (t: string) => createHash('sha256').update(t).digest();

const cookieName = (s: Session['scope']) => `elovet_${s}`;
const secure = () => env.PUBLIC_URL.startsWith('https://');
const DAYS = { clinica: 7, tutor: 60 };

/** Abre a sessão. Navegador recebe cookie httpOnly; o app nativo pede o token no corpo. */
export async function openSession(c: Context, db: Db, userId: string, scope: Session['scope'], clinicId: string | null) {
  const token = newToken();
  const maxAge = DAYS[scope] * 86400;
  await db.run(`insert into sessions (token_hash, user_id, scope, clinic_id, expires_at, user_agent) values ($1,$2,$3,$4, now() + make_interval(secs => $5), $6)`,
    [tokenHash(token), userId, scope, clinicId, maxAge, c.req.header('user-agent')?.slice(0, 200)]);
  if (c.req.header('x-elovet') === 'native') return { token };
  setCookie(c, cookieName(scope), token, { httpOnly: true, sameSite: 'Lax', secure: secure(), path: '/', maxAge });
  return {};
}
const presented = (c: Context, scope: Session['scope']) =>
  c.req.header('authorization')?.match(/^Bearer (.+)$/)?.[1] ?? getCookie(c, cookieName(scope));

export async function closeSession(c: Context, scope: Session['scope']) {
  const t = presented(c, scope);
  if (t) await root.run('delete from sessions where token_hash=$1', [tokenHash(t)]);
  deleteCookie(c, cookieName(scope), { path: '/' });
}

const demoSession = (scope: Session['scope']) => root.one<Session & { stale: boolean }>(
  `select u.id user_id, $1::text scope, case when $1 = 'clinica' then m.clinic_id end clinic_id, u.name, u.email, false stale
   from users u left join memberships m on m.user_id = u.id where u.email = $2 limit 1`, [scope, scope === 'clinica' ? 'helena@demo.elovet' : 'marina@demo.elovet']);

async function load(c: Context, scope: Session['scope']) {
  const t = presented(c, scope);
  const s = (t && await root.one<Session & { stale: boolean }>(
    `select s.user_id, s.scope, s.clinic_id, u.name, u.email, s.last_seen_at < now() - interval '10 min' as stale
     from sessions s join users u on u.id = s.user_id where s.token_hash=$1 and s.scope=$2 and s.expires_at > now()`, [tokenHash(t), scope])) || (env.DEMO && await demoSession(scope));
  if (!s) throw new Fail(401, 'Sua sessão terminou. Entre novamente.', 'sessao');
  if (t && s.stale) await root.run('update sessions set last_seen_at=now() where token_hash=$1', [tokenHash(t)]);
  return s;
}
export const requireTutor: MiddlewareHandler<Env> = async (c, next) => { c.set('session', await load(c, 'tutor')); await next(); };
export const requireStaff: MiddlewareHandler<Env> = async (c, next) => {
  const s = await load(c, 'clinica');
  const m = await root.one<Staff>(`select m.role, m.is_vet, c.timezone from memberships m join clinics c on c.id=m.clinic_id where m.clinic_id=$1 and m.user_id=$2 and m.active`, [s.clinic_id, s.user_id]);
  if (!m) throw new Fail(401, 'Seu acesso a esta clínica foi encerrado.', 'sessao');
  c.set('session', s); c.set('staff', m);
  await next();
};

export const clientIp = (c: Context) => {
  if (env.TRUST_PROXY) { const f = c.req.header('x-forwarded-for')?.split(',')[0]?.trim(); if (f) return f; }
  try { return getConnInfo(c).remote.address ?? 'local'; } catch { return 'local'; }
};
/** Limite persistido no banco: vale para todas as instâncias da API. */
export async function throttle(key: string, max: number, minutes: number) {
  const n = await root.one<{ n: number }>(`select count(*)::int n from auth_attempts where key=$1 and at > now() - make_interval(mins => $2)`, [key, minutes]);
  if (n!.n >= max) throw new Fail(429, 'Muitas tentativas. Aguarde alguns minutos e tente de novo.', 'limite');
  await root.run('insert into auth_attempts (key) values ($1)', [key]);
}
export const clearThrottle = (key: string) => root.run('delete from auth_attempts where key=$1', [key]);
