import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { closeSession, newToken, requireStaff, tokenHash } from '../auth.ts';
import { inClinic, root, tx, type Db, type Row } from '../db.ts';
import { env } from '../env.ts';
import { readUpload, saveFile, sendFile } from '../files.ts';
import { Fail, body, cents, date, email, id, instant, notFound, opt, optDate, optEmail, param, queryDate, text, type Env } from '../http.ts';
import { audit, money, notifyPet, when } from '../notify.ts';
import * as Q from '../queries.ts';
import { book, cancelAppointment, freeSlots, offerSlot } from '../schedule.ts';

export const clinic = new Hono<Env>();
clinic.use(requireStaff);
type C = Context<Env>;
const cid = (c: C) => c.var.session.clinic_id!;
const uid = (c: C) => c.var.session.user_id;
const run = <T>(c: C, fn: (db: Db) => Promise<T>) => inClinic(cid(c), fn);

// ── Permissões ──
const isAdmin = (c: C) => c.var.staff.role === 'admin';
const isClinical = (c: C) => c.var.staff.is_vet || ['admin', 'auxiliar'].includes(c.var.staff.role);
const isFinance = (c: C) => ['admin', 'recepcao'].includes(c.var.staff.role);
const allow = (ok: boolean, who: string) => { if (!ok) throw new Fail(403, `Esta ação é exclusiva de ${who}.`, 'permissao'); };
const admin = (c: C) => allow(isAdmin(c), 'administradores');
const vet = (c: C) => allow(c.var.staff.is_vet, 'médicos-veterinários');
const clinical = (c: C) => allow(isClinical(c), 'profissionais da equipe clínica');
const finance = (c: C) => allow(isFinance(c), 'administradores e recepção');

const petOf = async (db: Db, petId: string) => {
  const p = await db.one<Row>('select p.*, c.timezone from pets p join clinics c on c.id=p.clinic_id where p.id=$1', [petId]);
  if (!p) throw notFound('Paciente');
  return p;
};

// ── Sessão e clínica ──
clinic.get('/eu', async (c) => {
  const s = c.var.session;
  return c.json({
    user: { id: s.user_id, name: s.name, email: s.email }, ...c.var.staff,
    can: { admin: isAdmin(c), vet: c.var.staff.is_vet, clinical: isClinical(c), finance: isFinance(c) },
    clinic: await root.one('select id, slug, name, legal_name, cnpj, crmv, phone, whatsapp, email, address, brand_color, logo_file_id, timezone, hours, offer_minutes, plan from clinics where id=$1', [cid(c)]),
    clinics: await root.all('select c.id, c.name from memberships m join clinics c on c.id=m.clinic_id where m.user_id=$1 and m.active order by c.name', [s.user_id]),
    app_url: `${env.PUBLIC_URL}/app`,
  });
});
clinic.post('/trocar', async (c) => {
  const b = await body(c, z.object({ clinic_id: id }));
  const ok = await root.one('select 1 from memberships where clinic_id=$1 and user_id=$2 and active', [b.clinic_id, uid(c)]);
  if (!ok) throw notFound('Clínica');
  await root.run(`update sessions set clinic_id=$1 where user_id=$2 and scope='clinica' and clinic_id=$3`, [b.clinic_id, uid(c), cid(c)]);
  return c.json({});
});
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use horários no formato 08:00.');
clinic.patch('/clinica', async (c) => {
  admin(c);
  const b = await body(c, z.object({
    name: text(80).optional(), legal_name: opt(120), cnpj: opt(20), crmv: opt(30), phone: opt(20), whatsapp: opt(20), email: optEmail, address: opt(250),
    brand_color: z.string().toLowerCase().regex(/^#[0-9a-f]{6}$/, 'Use uma cor no formato #0f4c4f.').optional(),
    offer_minutes: z.number().int().min(5).max(1440).optional(),
    hours: z.partialRecord(z.enum(['0', '1', '2', '3', '4', '5', '6']), z.array(z.tuple([hhmm, hhmm]).refine(([a, b]) => a < b, 'O fim precisa ser depois do início.')).max(4)
      .refine((w) => w.every((x, i) => !i || w[i - 1]![1] <= x[0]), 'Os períodos do dia não podem se sobrepor.')).optional(),
  }));
  await run(c, async (db) => {
    await db.update('clinics', { id: cid(c) }, { ...b, hours: b.hours && JSON.stringify(b.hours) });
    await audit(db, cid(c), uid(c), 'alterou', 'clinica', cid(c));
  });
  return c.json({});
});
clinic.post('/clinica/logo', async (c) => {
  admin(c);
  const f = await readUpload(c, 'logo');
  await run(c, async (db) => {
    const old = await db.one('select logo_file_id from clinics where id=$1', [cid(c)]);
    const fid = await saveFile(db, { ...f, clinic_id: cid(c), created_by: uid(c) });
    await db.run('update clinics set logo_file_id=$2 where id=$1', [cid(c), fid]);
    if (old?.logo_file_id) await db.run('delete from files where id=$1', [old.logo_file_id]);
  });
  return c.json({}, 201);
});
clinic.get('/arquivos/:id', (c) => run(c, async (db) => {
  const f = await db.one('select kind from files where id=$1', [param(c)]);
  if (f?.kind === 'exame') clinical(c);
  return sendFile(c, db, param(c));
}));

// ── Painel do dia ──
clinic.get('/painel', async (c) => c.json(await run(c, async (db) => {
  const day = `(now() at time zone c.timezone)::date`;
  const local = (col: string) => `(${col} at time zone c.timezone)::date`;
  return {
    today: await Q.appointments(db, `a.status <> 'cancelado' and (a.starts_at at time zone $1)::date = (now() at time zone $1)::date`, [c.var.staff.timezone]),
    tasks: await db.all(`select t.*, p.name pet from tasks t left join pets p on p.id=t.pet_id where t.done_at is null order by t.urgent desc, t.created_at limit 100`),
    stays: isClinical(c) ? (await db.one<Row>('select count(*)::int n from hospitalizations where discharged_at is null'))!.n : null,
    drafts: c.var.staff.is_vet ? await db.all(`select r.id, r.pet_id, p.name pet, r.created_at from records r join pets p on p.id=r.pet_id where r.status='rascunho' and r.vet_id=$1 order by r.created_at`, [uid(c)]) : [],
    finance: isFinance(c) ? await db.one(`select
        coalesce(sum(amount_cents) filter (where ${local('paid_at')} = ${day}),0)::int today_cents,
        coalesce(sum(amount_cents) filter (where date_trunc('month', paid_at at time zone c.timezone) = date_trunc('month', now() at time zone c.timezone)),0)::int month_cents,
        coalesce(sum(amount_cents) filter (where paid_at is null and due_on < ${day}),0)::int overdue_cents
      from charges ch join clinics c on c.id=ch.clinic_id where cancelled_at is null`) : null,
  };
})));
clinic.post('/pendencias/:id/concluir', async (c) => {
  const n = await run(c, (db) => db.run('update tasks set done_at=now(), done_by=$2 where id=$1 and done_at is null', [param(c), uid(c)]));
  if (!n) throw notFound('Pendência');
  return c.json({});
});

// ── Agenda ──
clinic.get('/agenda', async (c) => {
  const from = queryDate(c, 'de'); const to = queryDate(c, 'ate');
  return c.json(await run(c, async (db) => ({
    appointments: await Q.appointments(db, `(a.starts_at at time zone $1)::date between $2 and $3`, [c.var.staff.timezone, from, to]),
    offers: await db.all(`select o.id, o.vet_id, o.starts_at, o.ends_at, o.expires_at, p.name pet from slot_offers o join pets p on p.id=o.pet_id
      where o.status='aberta' and o.expires_at > now() and (o.starts_at at time zone $1)::date between $2 and $3`, [c.var.staff.timezone, from, to]),
  })));
});
clinic.get('/horarios', async (c) => {
  const s = id.safeParse(c.req.query('servico'));
  if (!s.success) return c.json([]);
  const day = queryDate(c, 'dia');
  return c.json(await run(c, (db) => freeSlots(db, s.data, day, c.req.query('vet') || null)));
});
clinic.post('/agenda', async (c) => {
  const b = await body(c, z.object({ pet_id: id, service_id: id, vet_id: id, starts_at: instant, reason: opt(300), squeeze_in: z.boolean().default(false) }));
  return c.json(await run(c, async (db) => {
    const p = await petOf(db, b.pet_id);
    const aid = await book(db, { ...b, clinic_id: cid(c), origin: 'clinica', created_by: uid(c) });
    await notifyPet(db, p.id, { kind: 'agenda', title: `Atendimento de ${p.name} agendado`, body: when(b.starts_at, p.timezone), link: '/agenda' });
    return { id: aid };
  }), 201);
});
const FLOW: Record<string, string[]> = {
  agendado: ['confirmado', 'em_espera', 'faltou'], confirmado: ['em_espera', 'faltou'], em_espera: ['em_atendimento', 'faltou', 'concluido'], em_atendimento: ['concluido'],
};
clinic.post('/agenda/:id/status', async (c) => {
  const b = await body(c, z.object({ status: z.enum(['confirmado', 'em_espera', 'em_atendimento', 'concluido', 'faltou', 'cancelado']), reason: opt(300) }));
  return c.json(await run(c, async (db) => {
    const a = await db.one<Row>('select * from appointments where id=$1 for update', [param(c)]);
    if (!a) throw notFound('Atendimento');
    if (b.status === 'cancelado') {
      await cancelAppointment(db, a, b.reason ?? null);
      const p = await petOf(db, a.pet_id);
      await notifyPet(db, a.pet_id, { kind: 'agenda', title: `Atendimento de ${p.name} cancelado`, body: `${when(a.starts_at, p.timezone)}${b.reason ? `. ${b.reason}` : ''}`, link: '/agenda' });
      return { offered: a.squeeze_in ? false : await offerSlot(db, a as any) };
    }
    if (!FLOW[a.status]?.includes(b.status)) throw new Fail(409, 'O atendimento já mudou de situação. Atualize a página.');
    await db.run('update appointments set status=$2 where id=$1', [a.id, b.status]);
    return {};
  }));
});
clinic.post('/agenda/:id/remarcar', async (c) => {
  const b = await body(c, z.object({ starts_at: instant, vet_id: id }));
  return c.json(await run(c, async (db) => {
    const a = await db.one<Row>(`select * from appointments where id=$1 for update`, [param(c)]);
    if (!a || !['agendado', 'confirmado'].includes(a.status)) throw new Fail(409, 'Este atendimento não pode ser remarcado.');
    await db.run(`update appointments set status='cancelado', cancel_reason='Remarcado' where id=$1`, [a.id]);
    const nid = await book(db, { clinic_id: cid(c), pet_id: a.pet_id, service_id: a.service_id, vet_id: b.vet_id, starts_at: b.starts_at, reason: a.reason, origin: a.origin, created_by: uid(c) });
    const p = await petOf(db, a.pet_id);
    await notifyPet(db, a.pet_id, { kind: 'agenda', title: `Atendimento de ${p.name} remarcado`, body: `Novo horário: ${when(b.starts_at, p.timezone)}`, link: '/agenda' });
    if (!a.squeeze_in) await offerSlot(db, a as any);
    return { id: nid };
  }));
});
clinic.get('/lista-espera', async (c) => c.json(await run(c, (db) => db.all(`
  select w.id, w.pet_id, w.date_from, w.date_to, w.period, w.created_at, p.name pet, p.species, t.name tutor, t.phone tutor_phone, s.name service, u.name vet,
    (select jsonb_build_object('starts_at', o.starts_at, 'expires_at', o.expires_at) from slot_offers o where o.waitlist_id=w.id and o.status='aberta' and o.expires_at > now() limit 1) offer
  from waitlist w join pets p on p.id=w.pet_id join tutors t on t.id=p.tutor_id join services s on s.id=w.service_id left join users u on u.id=w.vet_id
  where w.status='aguardando' order by w.created_at`))));
export const waitSchema = z.object({ pet_id: id, service_id: id, vet_id: id.nullish(), date_from: date, date_to: date, period: z.enum(['manha', 'tarde', 'qualquer']) })
  .refine((v) => v.date_to >= v.date_from, { message: 'A data final precisa ser depois da inicial.', path: ['date_to'] });
clinic.post('/lista-espera', async (c) => {
  const b = await body(c, waitSchema);
  await run(c, (db) => db.insert('waitlist', { ...b, clinic_id: cid(c), created_by: uid(c) }));
  return c.json({}, 201);
});
clinic.delete('/lista-espera/:id', async (c) => {
  await run(c, async (db) => {
    await db.run(`update waitlist set status='removido' where id=$1 and status='aguardando'`, [param(c)]);
    const o = await db.one<Row>(`update slot_offers set status='recusada' where waitlist_id=$1 and status='aberta' returning *`, [param(c)]);
    if (o) await offerSlot(db, { ...o, ends_at: o.slot_ends_at } as any);
  });
  return c.json({});
});

// ── Serviços e equipe ──
clinic.get('/servicos', async (c) => c.json(await run(c, (db) => db.all('select * from services where active order by name'))));
const service = z.object({ name: text(80), minutes: z.number().int().min(5, 'Use ao menos 5 minutos.').max(480), price_cents: cents, online: z.boolean() });
clinic.post('/servicos', async (c) => { admin(c); const b = await body(c, service); return c.json(await run(c, (db) => db.insert('services', { ...b, clinic_id: cid(c) }, 'id')), 201); });
clinic.patch('/servicos/:id', async (c) => {
  admin(c); const b = await body(c, service.partial().extend({ active: z.boolean().optional() }));
  if (!await run(c, (db) => db.update('services', { id: param(c) }, b))) throw notFound('Serviço');
  return c.json({});
});
clinic.get('/equipe', async (c) => c.json({
  members: await root.all('select m.user_id, u.name, u.email, m.role, m.is_vet, m.crmv, m.active from memberships m join users u on u.id=m.user_id where m.clinic_id=$1 order by m.active desc, u.name', [cid(c)]),
  invites: isAdmin(c) ? await root.all(`select id, name, email, role, is_vet, expires_at from invites where clinic_id=$1 and kind='equipe' and used_at is null and expires_at > now() order by created_at desc`, [cid(c)]) : [],
}));
const role = z.enum(['admin', 'veterinario', 'recepcao', 'auxiliar']);
const memberFields = z.object({ role, is_vet: z.boolean(), crmv: opt(30) });
const needCrmv = (b: { is_vet?: boolean; crmv?: string | null }) => { if (b.is_vet && !b.crmv) throw new Fail(422, 'Informe o CRMV.', 'crmv'); };
clinic.post('/equipe/convites', async (c) => {
  admin(c);
  const b = await body(c, memberFields.extend({ name: text(100), email }));
  if (b.role === 'veterinario') b.is_vet = true;
  needCrmv(b);
  const token = newToken();
  await root.run(`insert into invites (token_hash, kind, clinic_id, role, is_vet, crmv, name, email, created_by, expires_at) values ($1,'equipe',$2,$3,$4,$5,$6,$7,$8, now() + interval '7 days')`,
    [tokenHash(token), cid(c), b.role, b.is_vet, b.crmv, b.name, b.email, uid(c)]);
  return c.json({ url: `${env.PUBLIC_URL}/convite/${token}` }, 201);
});
clinic.delete('/equipe/convites/:id', async (c) => { admin(c); await root.run('delete from invites where id=$1 and clinic_id=$2 and used_at is null', [param(c), cid(c)]); return c.json({}); });
clinic.patch('/equipe/:id', async (c) => {
  admin(c);
  const b = await body(c, memberFields.extend({ active: z.boolean() }));
  if (b.role === 'veterinario') b.is_vet = true;
  needCrmv(b);
  await tx(async (db) => {
    // Trava a clínica para que duas edições simultâneas não deixem a clínica sem administrador.
    await db.run('select 1 from clinics where id=$1 for update', [cid(c)]);
    if (!await db.update('memberships', { clinic_id: cid(c), user_id: param(c) }, b)) throw notFound('Pessoa');
    if (!await db.one(`select 1 from memberships where clinic_id=$1 and role='admin' and active`, [cid(c)])) throw new Fail(409, 'A clínica precisa de pelo menos um administrador ativo.');
    if (!b.active) await db.run(`delete from sessions where user_id=$1 and clinic_id=$2`, [param(c), cid(c)]);
  });
  return c.json({});
});

// ── Tutores ──
clinic.get('/tutores', async (c) => {
  const q = (c.req.query('q') ?? '').trim().slice(0, 80).replace(/[\\%_]/g, '\\$&');
  return c.json(await run(c, (db) => db.all(`select t.id, t.name, t.email, t.phone, t.user_id is not null connected,
      coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'species', p.species, 'photo_file_id', p.photo_file_id, 'breed', p.breed, 'deceased_at', p.deceased_at) order by p.name) from pets p where p.tutor_id=t.id),'[]') pets
    from tutors t where $1='' or t.name ilike '%'||$1||'%' or t.email ilike '%'||$1||'%' or t.phone ilike '%'||$1||'%' or exists (select 1 from pets p where p.tutor_id=t.id and (p.name ilike '%'||$1||'%' or p.microchip ilike $1||'%'))
    order by t.name limit 100`, [q])));
});
const tutor = z.object({ name: text(100, 'Informe o nome do tutor.'), email: optEmail, phone: opt(20), cpf: opt(20), address: opt(250), notes: opt(1000) });
clinic.post('/tutores', async (c) => { const b = await body(c, tutor); return c.json(await run(c, (db) => db.insert('tutors', { ...b, clinic_id: cid(c) }, 'id')), 201); });
clinic.get('/tutores/:id', async (c) => c.json(await run(c, async (db) => {
  const t = await db.one(`select id, name, email, phone, cpf, address, notes, user_id is not null connected from tutors where id=$1`, [param(c)]);
  if (!t) throw notFound('Tutor');
  return { ...t, pets: await db.all('select id, name, species, breed, photo_file_id, deceased_at from pets where tutor_id=$1 order by name', [param(c)]) };
})));
clinic.patch('/tutores/:id', async (c) => { const b = await body(c, tutor.partial()); if (!await run(c, (db) => db.update('tutors', { id: param(c) }, b))) throw notFound('Tutor'); return c.json({}); });
clinic.post('/tutores/:id/convite', async (c) => {
  const t = await run(c, (db) => db.one<Row>('select * from tutors where id=$1', [param(c)]));
  if (!t) throw notFound('Tutor');
  if (t.user_id) throw new Fail(409, 'Este tutor já usa o aplicativo.');
  const token = newToken();
  await tx(async (db) => {
    await db.run(`delete from invites where kind='tutor' and tutor_id=$1 and clinic_id=$2 and used_at is null`, [t.id, cid(c)]);
    await db.run(`insert into invites (token_hash, kind, clinic_id, tutor_id, name, email, created_by, expires_at) values ($1,'tutor',$2,$3,$4,$5,$6, now() + interval '7 days')`, [tokenHash(token), cid(c), t.id, t.name, t.email, uid(c)]);
  });
  return c.json({ url: `${env.PUBLIC_URL}/app/convite/${token}`, phone: t.phone, name: t.name }, 201);
});

// ── Pacientes ──
export const petSchema = z.object({
  name: text(60, 'Informe o nome do animal.'), species: z.enum(['cao', 'gato', 'ave', 'roedor', 'reptil', 'outro'], 'Escolha a espécie.'), breed: opt(60), sex: z.enum(['macho', 'femea']).nullish(),
  neutered: z.boolean().nullish(), birth_date: optDate, color: opt(60), microchip: opt(30), allergies: opt(500),
});
clinic.post('/pacientes', async (c) => { const b = await body(c, petSchema.extend({ tutor_id: id })); return c.json(await run(c, (db) => db.insert('pets', { ...b, clinic_id: cid(c) }, 'id')), 201); });
clinic.patch('/pacientes/:id', async (c) => { const b = await body(c, petSchema.partial().extend({ deceased_at: optDate })); if (!await run(c, (db) => db.update('pets', { id: param(c) }, b))) throw notFound('Paciente'); return c.json({}); });
clinic.post('/pacientes/:id/foto', async (c) => {
  const f = await readUpload(c, 'foto');
  await run(c, async (db) => { await petOf(db, param(c)); await db.run('update pets set photo_file_id=$2 where id=$1', [param(c), await saveFile(db, { ...f, clinic_id: cid(c), pet_id: param(c), created_by: uid(c) })]); });
  return c.json({}, 201);
});
clinic.get('/pacientes/:id', async (c) => c.json(await run(c, async (db) => {
  const p = param(c);
  const pet = await db.one('select p.*, t.name tutor, t.phone tutor_phone, t.user_id is not null connected from pets p join tutors t on t.id=p.tutor_id where p.id=$1', [p]);
  if (!pet) throw notFound('Paciente');
  const cl = isClinical(c);
  if (cl) await audit(db, cid(c), uid(c), 'consultou', 'prontuario', p);
  return {
    pet, appointments: await Q.appointments(db, 'a.pet_id=$1', [p], 'order by a.starts_at desc limit 50'), vaccinations: await Q.vaccinations(db, p), weights: await Q.weights(db, p),
    records: cl ? await Q.records(db, p, true) : [], prescriptions: cl ? await Q.prescriptions(db, p) : [], exams: cl ? await Q.exams(db, p) : [], followups: cl ? await Q.followups(db, 'f.pet_id=$1', [p]) : [],
    stays: cl ? await Q.stays(db, 'h.pet_id=$1', [p]) : [], quotes: await Q.quotes(db, 'q.pet_id=$1', [p]), charges: isFinance(c) ? await Q.charges(db, 'ch.pet_id=$1', [p]) : [],
  };
})));
clinic.post('/pacientes/:id/pesos', async (c) => {
  clinical(c);
  const b = await body(c, z.object({ kg: z.number({ error: 'Informe o peso.' }).positive('Informe o peso.').max(1500), measured_on: date }));
  await run(c, (db) => db.insert('weights', { ...b, clinic_id: cid(c), pet_id: param(c), created_by: uid(c) }));
  return c.json({}, 201);
});
clinic.post('/pacientes/:id/vacinas', async (c) => {
  vet(c);
  const b = await body(c, z.object({ vaccine: text(80, 'Informe a vacina.'), manufacturer: opt(80), lot: text(40, 'Informe o lote.'), lot_expires_on: optDate, applied_on: date, next_due_on: optDate }));
  if (b.next_due_on && b.next_due_on <= b.applied_on) throw new Fail(422, 'O reforço precisa ser depois da aplicação.', 'next_due_on');
  if (b.lot_expires_on && b.lot_expires_on < b.applied_on) throw new Fail(422, 'Este lote já estava vencido na data da aplicação.', 'lot_expires_on');
  await run(c, async (db) => {
    const p = await petOf(db, param(c));
    await db.insert('vaccinations', { ...b, clinic_id: cid(c), pet_id: p.id, vet_id: uid(c) });
    await notifyPet(db, p.id, { kind: 'vacina', title: `Carteirinha de ${p.name} atualizada`, body: b.vaccine, link: `/pets/${p.id}/vacinas` });
  });
  return c.json({}, 201);
});

// ── Prontuário ──
const recordFields = z.object({ complaint: opt(2000), anamnesis: opt(10000), exam: opt(10000), diagnosis: opt(5000), conduct: opt(10000), guidance: opt(5000), internal_notes: opt(5000),
  weight_kg: z.number().positive('Informe um peso válido.').max(1500).nullish(), temperature_c: z.number().min(20, 'Confira a temperatura.').max(50, 'Confira a temperatura.').nullish(), heart_rate: z.number().int().min(0).max(1000).nullish(), resp_rate: z.number().int().min(0).max(1000).nullish() });
clinic.post('/prontuarios', async (c) => {
  vet(c);
  const b = await body(c, z.object({ pet_id: id, appointment_id: id.nullish() }));
  return c.json(await run(c, async (db) => {
    await petOf(db, b.pet_id);
    if (b.appointment_id) {
      const a = await db.one<Row>('select a.*, r.id record_id from appointments a left join records r on r.appointment_id=a.id where a.id=$1 and a.pet_id=$2 for update of a', [b.appointment_id, b.pet_id]);
      if (!a) throw notFound('Atendimento');
      if (a.record_id) return { id: a.record_id };
      if (['cancelado', 'faltou'].includes(a.status)) throw new Fail(409, 'Este atendimento foi cancelado.');
      if (a.status !== 'concluido') await db.run(`update appointments set status='em_atendimento' where id=$1`, [a.id]);
      return db.insert('records', { clinic_id: cid(c), pet_id: b.pet_id, appointment_id: a.id, vet_id: uid(c), complaint: a.reason }, 'id');
    }
    return db.insert('records', { clinic_id: cid(c), pet_id: b.pet_id, vet_id: uid(c) }, 'id');
  }), 201);
});
const draft = async (c: C, db: Db) => {
  const r = await db.one<Row>('select * from records where id=$1 for update', [param(c)]);
  if (!r) throw notFound('Prontuário');
  if (r.status !== 'rascunho') throw new Fail(409, 'Este prontuário já foi finalizado. Use um adendo para corrigir ou complementar.', 'finalizado');
  if (r.vet_id !== uid(c)) throw new Fail(403, 'Somente o veterinário responsável pode editar este prontuário.', 'permissao');
  return r;
};
clinic.patch('/prontuarios/:id', async (c) => { vet(c); const b = await body(c, recordFields); await run(c, async (db) => { await draft(c, db); await db.update('records', { id: param(c) }, b); }); return c.json({}); });
clinic.delete('/prontuarios/:id', async (c) => {
  vet(c);
  await run(c, async (db) => {
    const r = await draft(c, db);
    if (await db.one('select 1 from prescriptions where record_id=$1 union all select 1 from exams where record_id=$1', [r.id])) throw new Fail(409, 'Este atendimento já tem receita ou exame. Finalize o prontuário em vez de descartar.');
    await db.run('delete from records where id=$1', [r.id]);
    if (r.appointment_id) await db.run(`update appointments set status='em_espera' where id=$1 and status='em_atendimento'`, [r.appointment_id]);
    await audit(db, cid(c), uid(c), 'descartou rascunho', 'prontuario', r.id);
  });
  return c.json({});
});
clinic.post('/prontuarios/:id/finalizar', async (c) => {
  vet(c);
  const b = await body(c, recordFields.extend({ followups: z.array(z.object({ question: text(200), scheduled_at: instant })).max(10).default([]) }));
  const { followups, ...fields } = b;
  await run(c, async (db) => {
    const r = { ...(await draft(c, db)), ...fields } as Row;
    if (!r.diagnosis) throw new Fail(422, 'Registre o diagnóstico ou a suspeita antes de finalizar.', 'diagnosis');
    if (!r.conduct) throw new Fail(422, 'Registre a conduta antes de finalizar.', 'conduct');
    await db.update('records', { id: r.id }, { ...fields, status: 'finalizado', finalized_at: new Date() });
    if (r.appointment_id) await db.run(`update appointments set status='concluido' where id=$1`, [r.appointment_id]);
    const p = await petOf(db, r.pet_id);
    if (r.weight_kg) await db.run(`insert into weights (clinic_id, pet_id, kg, measured_on, created_by) values ($1,$2,$3,(now() at time zone $4)::date,$5)`, [cid(c), p.id, r.weight_kg, p.timezone, uid(c)]);
    for (const f of followups) await db.insert('followups', { ...f, clinic_id: cid(c), pet_id: p.id, record_id: r.id });
    await notifyPet(db, p.id, { kind: 'consulta', title: `Resumo da consulta de ${p.name}`, body: 'As orientações do veterinário já estão no app.', link: `/pets/${p.id}/historico` });
    await audit(db, cid(c), uid(c), 'finalizou', 'prontuario', r.id);
  });
  return c.json({});
});
clinic.post('/prontuarios/:id/adendos', async (c) => {
  vet(c);
  const b = await body(c, z.object({ body: text(5000, 'Escreva o adendo.') }));
  await run(c, async (db) => {
    const r = await db.one<Row>(`select pet_id from records where id=$1 and status='finalizado'`, [param(c)]);
    if (!r) throw notFound('Prontuário finalizado');
    await db.insert('record_addenda', { clinic_id: cid(c), record_id: param(c), pet_id: r.pet_id, author_id: uid(c), body: b.body });
    await audit(db, cid(c), uid(c), 'adendo', 'prontuario', param(c));
  });
  return c.json({}, 201);
});
clinic.post('/pacientes/:id/acompanhamentos', async (c) => {
  vet(c);
  const b = await body(c, z.object({ question: text(200), scheduled_at: instant }));
  await run(c, (db) => db.insert('followups', { ...b, clinic_id: cid(c), pet_id: param(c) }));
  return c.json({}, 201);
});

// ── Receitas ──
clinic.post('/pacientes/:id/receitas', async (c) => {
  vet(c);
  const b = await body(c, z.object({ notes: opt(2000), record_id: id.nullish(), items: z.array(z.object({
    medication: text(120, 'Informe o medicamento.'), dose: text(80, 'Informe a dose.'), route: text(40, 'Informe a via.'), every_hours: z.number({ error: 'Informe o intervalo.' }).int().min(1, 'Informe o intervalo.').max(720),
    days: z.number({ error: 'Informe a duração.' }).int().min(1, 'Informe a duração.').max(180), starts_at: instant, instructions: opt(500) })).min(1, 'Inclua ao menos um medicamento.').max(20) }));
  return c.json(await run(c, async (db) => {
    const p = await petOf(db, param(c));
    const rid = (await db.insert('prescriptions', { clinic_id: cid(c), pet_id: p.id, record_id: b.record_id, vet_id: uid(c), notes: b.notes }, 'id'))!.id;
    for (const [position, i] of b.items.entries()) {
      const item = (await db.insert('prescription_items', { ...i, position, clinic_id: cid(c), pet_id: p.id, prescription_id: rid }, 'id'))!.id;
      await db.run(`insert into doses (clinic_id, pet_id, item_id, due_at) select $1,$2,$3, s from generate_series($4::timestamptz, $4::timestamptz + make_interval(hours => $5 * 24) - interval '1 second', make_interval(hours => $6)) s`,
        [cid(c), p.id, item, i.starts_at, i.days, i.every_hours]);
    }
    await notifyPet(db, p.id, { kind: 'receita', title: `Nova receita para ${p.name}`, body: b.items.map((i) => i.medication).join(', '), link: '/cuidados' });
    await audit(db, cid(c), uid(c), 'emitiu', 'receita', rid);
    return { id: rid };
  }), 201);
});
clinic.post('/receitas/:id/suspender', async (c) => {
  vet(c);
  await run(c, async (db) => {
    const r = await db.one<Row>(`update prescriptions r set status='suspensa' from pets p where p.id=r.pet_id and r.id=$1 and r.status='ativa' returning r.pet_id, p.name pet`, [param(c)]);
    if (!r) throw notFound('Receita ativa');
    await notifyPet(db, r.pet_id, { kind: 'receita', title: `Tratamento de ${r.pet} suspenso`, body: 'O veterinário suspendeu esta receita. Não administre as próximas doses.', link: '/cuidados' });
    await audit(db, cid(c), uid(c), 'suspendeu', 'receita', param(c));
  });
  return c.json({});
});

// ── Exames ──
clinic.post('/pacientes/:id/exames', async (c) => { vet(c); const b = await body(c, z.object({ name: text(120, 'Informe o exame.'), record_id: id.nullish() })); return c.json(await run(c, (db) => db.insert('exams', { ...b, clinic_id: cid(c), pet_id: param(c), requested_by: uid(c) }, 'id')), 201); });
clinic.post('/exames/:id/arquivo', async (c) => {
  clinical(c);
  const f = await readUpload(c, 'exame');
  await run(c, async (db) => {
    const e = await db.one<Row>(`select pet_id from exams where id=$1 and status='solicitado'`, [param(c)]);
    if (!e) throw notFound('Exame em aberto');
    await db.run('update exams set file_id=$2 where id=$1', [param(c), await saveFile(db, { ...f, clinic_id: cid(c), pet_id: e.pet_id, created_by: uid(c) })]);
  });
  return c.json({}, 201);
});
clinic.post('/exames/:id/liberar', async (c) => {
  vet(c);
  const b = await body(c, z.object({ result: opt(10000) }));
  await run(c, async (db) => {
    const e = await db.one<Row>(`select e.*, p.name pet from exams e join pets p on p.id=e.pet_id where e.id=$1 and e.status='solicitado' for update of e`, [param(c)]);
    if (!e) throw notFound('Exame em aberto');
    if (!b.result && !e.file_id) throw new Fail(422, 'Escreva o resultado ou anexe o laudo.', 'result');
    await db.run(`update exams set status='liberado', result=$2, released_at=now() where id=$1`, [e.id, b.result ?? null]);
    await notifyPet(db, e.pet_id, { kind: 'exame', title: `Resultado de exame de ${e.pet}`, body: e.name, link: `/pets/${e.pet_id}/exames` });
  });
  return c.json({});
});

// ── Orçamentos e recebimentos ──
clinic.get('/orcamentos', async (c) => c.json(await run(c, (db) => Q.quotes(db, 'true', []))));
clinic.post('/pacientes/:id/orcamentos', async (c) => {
  const b = await body(c, z.object({ title: text(120, 'Dê um título ao orçamento.'), notes: opt(2000), valid_until: date, items: z.array(z.object({ description: text(150, 'Descreva o item.'), qty: z.number().positive('Informe a quantidade.').max(9999), unit_cents: cents })).min(1, 'Inclua ao menos um item.').max(60) }));
  return c.json(await run(c, async (db) => {
    const p = await petOf(db, param(c));
    const total_cents = b.items.reduce((s, i) => s + Math.round(i.qty * i.unit_cents), 0);
    const q = (await db.insert('quotes', { clinic_id: cid(c), pet_id: p.id, title: b.title, notes: b.notes, valid_until: b.valid_until, total_cents, created_by: uid(c) }, 'id'))!.id;
    for (const [position, i] of b.items.entries()) await db.insert('quote_items', { ...i, position, clinic_id: cid(c), pet_id: p.id, quote_id: q });
    await notifyPet(db, p.id, { kind: 'orcamento', title: `Orçamento para ${p.name}`, body: `${b.title}, ${money(total_cents)}`, link: '/financeiro', ownerOnly: true });
    return { id: q };
  }), 201);
});
clinic.post('/orcamentos/:id/cancelar', async (c) => { if (!await run(c, (db) => db.run(`update quotes set status='cancelado' where id=$1 and status='enviado'`, [param(c)]))) throw new Fail(409, 'Este orçamento já foi respondido.'); return c.json({}); });
clinic.get('/recebimentos', async (c) => { finance(c); return c.json(await run(c, (db) => Q.charges(db, 'true', []))); });
clinic.post('/pacientes/:id/cobrancas', async (c) => {
  finance(c);
  const b = await body(c, z.object({ description: text(150, 'Descreva a cobrança.'), amount_cents: cents.min(1, 'Informe um valor.'), due_on: date }));
  return c.json(await run(c, async (db) => {
    const p = await petOf(db, param(c));
    const r = await db.insert('charges', { ...b, clinic_id: cid(c), pet_id: p.id }, 'id');
    await notifyPet(db, p.id, { kind: 'financeiro', title: 'Nova cobrança', body: `${b.description}, ${money(b.amount_cents)}`, link: '/financeiro', ownerOnly: true });
    return r;
  }), 201);
});
clinic.post('/cobrancas/:id/receber', async (c) => {
  finance(c);
  const b = await body(c, z.object({ method: z.enum(['pix', 'dinheiro', 'debito', 'credito', 'transferencia'], 'Escolha a forma de pagamento.') }));
  await run(c, async (db) => {
    const r = await db.one<Row>('update charges set paid_at=now(), method=$2, received_by=$3 where id=$1 and paid_at is null and cancelled_at is null returning *', [param(c), b.method, uid(c)]);
    if (!r) throw new Fail(409, 'Esta cobrança já foi recebida ou cancelada.');
    await notifyPet(db, r.pet_id, { kind: 'financeiro', title: 'Pagamento registrado', body: `${r.description}, ${money(r.amount_cents)}`, link: '/financeiro', ownerOnly: true });
    await audit(db, cid(c), uid(c), 'recebeu', 'cobranca', r.id);
  });
  return c.json({});
});
clinic.post('/cobrancas/:id/cancelar', async (c) => {
  finance(c);
  await run(c, async (db) => { if (!await db.run('update charges set cancelled_at=now() where id=$1 and paid_at is null and cancelled_at is null', [param(c)])) throw new Fail(409, 'Somente cobranças em aberto podem ser canceladas.'); await audit(db, cid(c), uid(c), 'cancelou', 'cobranca', param(c)); });
  return c.json({});
});

// ── Internação ──
const condition = z.enum(['melhorando', 'estavel', 'atencao', 'critico'], 'Escolha a condição.');
clinic.get('/internacoes', async (c) => { clinical(c); return c.json(await run(c, (db) => Q.stays(db, `h.discharged_at is null or h.discharged_at > now() - interval '30 days'`, []))); });
clinic.post('/pacientes/:id/internacoes', async (c) => {
  vet(c);
  const b = await body(c, z.object({ bed: text(40, 'Informe o leito.'), reason: text(500, 'Informe o motivo.') }));
  return c.json(await run(c, async (db) => {
    const p = await petOf(db, param(c));
    const r = await db.insert('hospitalizations', { ...b, clinic_id: cid(c), pet_id: p.id, created_by: uid(c) }, 'id');
    await notifyPet(db, p.id, { kind: 'internacao', title: `${p.name} está internado(a)`, body: 'Você receberá os boletins da equipe por aqui.', link: `/pets/${p.id}/internacao` });
    return r;
  }), 201);
});
clinic.post('/internacoes/:id/boletins', async (c) => {
  clinical(c);
  const b = await body(c, z.object({ condition, body: text(3000, 'Escreva o boletim.'), published: z.boolean().default(true) }));
  await run(c, async (db) => {
    const h = await db.one<Row>('select h.pet_id, p.name pet from hospitalizations h join pets p on p.id=h.pet_id where h.id=$1 and h.discharged_at is null', [param(c)]);
    if (!h) throw notFound('Internação ativa');
    await db.insert('bulletins', { ...b, clinic_id: cid(c), pet_id: h.pet_id, hospitalization_id: param(c), author_id: uid(c) });
    if (b.published) await notifyPet(db, h.pet_id, { kind: 'internacao', title: `Novo boletim de ${h.pet}`, body: b.body.slice(0, 120), link: `/pets/${h.pet_id}/internacao` });
  });
  return c.json({}, 201);
});
clinic.post('/internacoes/:id/alta', async (c) => {
  vet(c);
  const b = await body(c, z.object({ discharge_notes: text(3000, 'Escreva as orientações de alta.') }));
  await run(c, async (db) => {
    const h = await db.one<Row>('update hospitalizations h set discharged_at=now(), discharge_notes=$2 from pets p where p.id=h.pet_id and h.id=$1 and h.discharged_at is null returning h.pet_id, p.name pet', [param(c), b.discharge_notes]);
    if (!h) throw notFound('Internação ativa');
    await notifyPet(db, h.pet_id, { kind: 'internacao', title: `${h.pet} recebeu alta`, body: 'Veja as orientações para casa.', link: `/pets/${h.pet_id}/internacao` });
  });
  return c.json({});
});
clinic.post('/sair', async (c) => { await closeSession(c, 'clinica'); return c.json({}); });
