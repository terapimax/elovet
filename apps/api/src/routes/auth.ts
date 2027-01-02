import { waitUntil } from '@vercel/functions';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { clearThrottle, clientIp, closeSession, dummyVerify, hashPassword, newToken, openSession, throttle, tokenHash, verifyPassword } from '../auth.ts';
import { BRAND } from '../brand.ts';
import { inClinic, root, tx, type Db, type Row } from '../db.ts';
import { env } from '../env.ts';
import { Fail, body, email, notFound, opt, password, text } from '../http.ts';
import { mailEnabled, sendMail } from '../mail.ts';
import { notifyPet, task } from '../notify.ts';

export const TERMS_VERSION = '2027-01';
const scope = z.enum(['clinica', 'tutor']);
const terms = z.literal(true, 'É preciso aceitar os termos para continuar.');
const phone = z.string({ error: 'Informe o telefone.' }).trim().regex(/^[\d\s()+-]{10,20}$/, 'Informe um telefone com DDD.');
export const auth = new Hono();

const slugify = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-$/, '');

async function createUser(db: Db, u: { name: string; email: string; phone?: string | null; password: string }) {
  const password_hash = await hashPassword(u.password);
  const r = await db.one<{ id: string }>(`insert into users (name, email, phone, password_hash, terms_version, terms_accepted_at) values ($1,$2,$3,$4,$5,now()) on conflict (email) do nothing returning id`,
    [u.name, u.email, u.phone ?? null, password_hash, TERMS_VERSION]);
  if (!r) throw new Fail(409, 'Já existe uma conta com este e-mail. Entre com a sua senha.', 'conta_existe');
  return r.id;
}
async function checkPassword(c: Context, mail: string, pw: string) {
  const key = `login:${mail}`;
  await throttle(key, 8, 15);
  await throttle(`ip:${clientIp(c)}`, 60, 15);
  const u = await root.one<Row>('select id, password_hash from users where email=$1', [mail]);
  const ok = u ? await verifyPassword(pw, u.password_hash) : await dummyVerify(pw);
  if (!ok) throw new Fail(401, 'E-mail ou senha incorretos.', 'credenciais');
  await clearThrottle(key);
  return u!.id as string;
}

auth.post('/registrar-clinica', async (c) => {
  const b = await body(c, z.object({ clinic_name: text(80, 'Informe o nome da clínica.'), name: text(100, 'Informe seu nome.'), email, password, is_vet: z.boolean(), crmv: opt(30), terms }));
  if (b.is_vet && !b.crmv) throw new Fail(422, 'Informe o CRMV para atender como veterinário.', 'crmv');
  await throttle(`cad:${clientIp(c)}`, 20, 60);
  const r = await tx(async (db) => {
    const user = await createUser(db, b);
    const base = slugify(b.clinic_name);
    const head = base.length >= 3 ? base : `clinica-${base}`.replace(/-$/, '');
    let slug = head;
    while (await db.one('select 1 from clinics where slug=$1', [slug])) slug = `${head}-${Math.floor(Math.random() * 9000 + 1000)}`;
    const clinic = (await db.insert('clinics', { name: b.clinic_name, slug, email: b.email }, 'id'))!.id;
    await db.insert('memberships', { clinic_id: clinic, user_id: user, role: 'admin', is_vet: b.is_vet, crmv: b.crmv });
    await db.run(`select set_config('app.clinic_id', $1, true)`, [clinic]);
    for (const [name, minutes, price_cents] of [['Consulta', 30, 18000], ['Retorno', 30, 0], ['Vacinação', 30, 9000]])
      await db.insert('services', { clinic_id: clinic, name, minutes, price_cents });
    return openSession(c, db, user, 'clinica', clinic);
  });
  return c.json(r, 201);
});

auth.post('/registrar-tutor', async (c) => {
  const b = await body(c, z.object({ slug: text(50), name: text(100, 'Informe seu nome.'), phone, email, password, terms }));
  await throttle(`cad:${clientIp(c)}`, 20, 60);
  const clinic = await root.one('select id from clinics where slug=$1', [b.slug]);
  if (!clinic) throw notFound('Clínica');
  const r = await tx(async (db) => {
    const user = await createUser(db, b);
    await db.run(`select set_config('app.clinic_id', $1, true)`, [clinic.id]);
    // Um cadastro existente nunca é vinculado só pelo e-mail digitado: isso exige convite da clínica.
    const dup = await db.one('select name from tutors where lower(email)=$1 and user_id is null', [b.email]);
    await db.insert('tutors', { clinic_id: clinic.id, user_id: user, name: b.name, email: b.email, phone: b.phone });
    await task(db, { clinic_id: clinic.id, kind: 'cadastro', title: `${b.name} criou conta pelo app`,
      detail: dup ? `Já existe um cadastro com o mesmo e-mail (${dup.name}). Confira se é a mesma pessoa.` : 'Confira os dados do novo tutor.' });
    return openSession(c, db, user, 'tutor', null);
  });
  return c.json(r, 201);
});

auth.post('/entrar', async (c) => {
  const b = await body(c, z.object({ email, password: z.string({ error: 'Informe a senha.' }).min(1, 'Informe a senha.').max(200), scope }));
  const user = await checkPassword(c, b.email, b.password);
  let clinic: string | null = null;
  if (b.scope === 'clinica') {
    const m = await root.one('select clinic_id from memberships where user_id=$1 and active order by created_at limit 1', [user]);
    if (!m) throw new Fail(403, 'Esta conta não faz parte da equipe de nenhuma clínica. Se você é tutor, entre pelo aplicativo.', 'sem_acesso');
    clinic = m.clinic_id;
  }
  return c.json(await openSession(c, root, user, b.scope, clinic));
});

auth.post('/sair', async (c) => {
  await closeSession(c, (await body(c, z.object({ scope }))).scope);
  return c.json({});
});

auth.post('/esqueci', async (c) => {
  if (!mailEnabled) throw new Fail(503, 'A recuperação de senha por e-mail ainda não está ativa neste ambiente.', 'email');
  const b = await body(c, z.object({ email, scope }));
  await throttle(`rec:${b.email}`, 3, 60);
  await throttle(`rec-ip:${clientIp(c)}`, 20, 60);
  const u = await root.one('select id, name from users where email=$1', [b.email]);
  if (u) {
    const t = newToken();
    await root.run(`insert into password_resets values ($1,$2,$3, now() + interval '1 hour')`, [tokenHash(t), u.id, b.scope]);
    const link = `${env.PUBLIC_URL}${b.scope === 'tutor' ? '/app' : ''}/redefinir/${t}`;
    // Sem esperar o envio: o tempo de resposta não pode indicar que a conta existe.
    waitUntil(sendMail(b.email, `Redefinir sua senha no ${BRAND}`, `Olá, ${u.name}.\n\nPara criar uma nova senha, acesse o link abaixo em até 1 hora:\n${link}\n\nSe você não pediu isso, ignore esta mensagem.`)
      .catch((e) => console.error('falha ao enviar e-mail', e.message)));
  }
  return c.json({});
});

auth.post('/redefinir', async (c) => {
  const b = await body(c, z.object({ token: text(100), password }));
  const password_hash = await hashPassword(b.password);
  const scope = await tx(async (db) => {
    const r = await db.one('update password_resets set used_at=now() where token_hash=$1 and used_at is null and expires_at > now() returning user_id, scope', [tokenHash(b.token)]);
    if (!r) throw new Fail(410, 'Este link expirou ou já foi usado. Peça um novo.', 'link');
    await db.run('update users set password_hash=$2 where id=$1', [r.user_id, password_hash]);
    await db.run('delete from sessions where user_id=$1', [r.user_id]);
    await db.run('update password_resets set used_at=now() where user_id=$1 and used_at is null', [r.user_id]);
    return r.scope;
  });
  return c.json({ scope });
});

// ── Convites ──
const findInvite = (db: Db, token: string, lock = '') => db.one<Row>(`select i.*, c.name clinic_name, c.slug, c.brand_color, c.logo_file_id is not null has_logo
  from invites i join clinics c on c.id=i.clinic_id where i.token_hash=$1 and i.used_at is null and i.expires_at > now() ${lock}`, [tokenHash(token)]);
const gone = () => new Fail(410, 'Este convite expirou ou já foi usado. Peça um novo à clínica.', 'convite');

auth.get('/convite/:token', async (c) => {
  const i = await findInvite(root, c.req.param('token'));
  if (!i) throw gone();
  const pets = i.pet_ids?.length ? await inClinic(i.clinic_id, (db) => db.all('select name from pets where id = any($1)', [i.pet_ids])) : [];
  return c.json({ kind: i.kind, name: i.name, email: i.email, clinic: { name: i.clinic_name, slug: i.slug, brand_color: i.brand_color, has_logo: i.has_logo }, pets: pets.map((p) => p.name) });
});

auth.post('/convite/:token', async (c) => {
  const b = await body(c, z.object({ has_account: z.boolean(), name: opt(100), phone: opt(20), email, password: z.string().max(200), terms }));
  const pre = await findInvite(root, c.req.param('token'));
  if (!pre) throw gone();
  if (pre.kind === 'equipe' && pre.email !== b.email) throw new Fail(422, `Este convite foi enviado para ${pre.email}.`, 'email');
  if (!b.has_account) {
    const p = password.safeParse(b.password);
    if (!p.success) throw new Fail(422, p.error.issues[0]!.message, 'password');
    if (!b.name) throw new Fail(422, 'Informe seu nome.', 'name');
  }
  const known = b.has_account ? await checkPassword(c, b.email, b.password) : null;
  const r = await tx(async (db) => {
    const i = await findInvite(db, c.req.param('token'), 'for update of i');
    if (!i) throw gone();
    const user = known ?? await createUser(db, { name: b.name!, email: b.email, phone: b.phone, password: b.password });
    await db.run('update invites set used_at=now() where id=$1', [i.id]);
    await db.run(`select set_config('app.clinic_id', $1, true)`, [i.clinic_id]);
    if (i.kind === 'equipe') {
      await db.run(`insert into memberships (clinic_id, user_id, role, is_vet, crmv) values ($1,$2,$3,$4,$5)
        on conflict (clinic_id, user_id) do update set role=excluded.role, is_vet=excluded.is_vet, crmv=excluded.crmv, active=true`, [i.clinic_id, user, i.role, i.is_vet, i.crmv]);
      return openSession(c, db, user, 'clinica', i.clinic_id);
    }
    if (i.kind === 'tutor') {
      if (await db.one('select 1 from tutors where user_id=$1', [user])) throw new Fail(409, 'Esta conta já está vinculada a outro cadastro nesta clínica. Peça à equipe para unificar os cadastros.');
      const n = await db.run('update tutors set user_id=$2, email=coalesce(email,$3) where id=$1 and user_id is null', [i.tutor_id, user, b.email]);
      if (!n) throw new Fail(409, 'Este cadastro já está vinculado a uma conta.');
    } else {
      await db.run(`insert into pet_caregivers (clinic_id, pet_id, user_id) select clinic_id, id, $2 from pets where id = any($1) on conflict do nothing`, [i.pet_ids, user]);
      const who = await db.one('select name from users where id=$1', [user]);
      for (const p of i.pet_ids) await notifyPet(db, p, { kind: 'familia', title: `${who!.name} agora ajuda a cuidar`, body: 'O convite de familiar foi aceito.', link: `/pets/${p}/familia`, ownerOnly: true });
    }
    return openSession(c, db, user, 'tutor', null);
  });
  return c.json(r, 201);
});
