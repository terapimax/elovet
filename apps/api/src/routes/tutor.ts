import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { newToken, requireTutor, tokenHash, verifyPassword, throttle } from '../auth.ts';
import { inClinic, root, type Db, type Row } from '../db.ts';
import { env } from '../env.ts';
import { readUpload, saveFile, sendFile } from '../files.ts';
import { Fail, body, date, id, instant, notFound, opt, param, queryDate, text, type Env } from '../http.ts';
import { money, notifyPet, task, when } from '../notify.ts';
import * as Q from '../queries.ts';
import { book, cancelAppointment, freeSlots, offerSlot, taken } from '../schedule.ts';
import { petSchema, waitSchema } from './clinic.ts';

export const tutor = new Hono<Env>();
tutor.use(requireTutor);
type C = Context<Env>;
type Access = { clinic_id: string; tutor_id: string | null; pet_id: string | null; owner: boolean };
const uid = (c: C) => c.var.session.user_id;
const first = (c: C) => c.var.session.name.split(' ')[0]!;
const access = (c: C) => root.all<Access>('select * from tutor_access($1)', [uid(c)]);

/** Abre o contexto da clínica do animal. Um id alheio responde como inexistente. */
async function withPet<T>(c: C, petId: string, fn: (db: Db, a: Access & { pet: Row }) => Promise<T>, ownerOnly = false) {
  const a = (await access(c)).find((x) => x.pet_id === petId);
  if (!a) throw notFound('Animal');
  if (ownerOnly && !a.owner) throw new Fail(403, 'Somente o tutor titular pode fazer isso.', 'permissao');
  return inClinic(a.clinic_id, async (db) => fn(db, { ...a, pet: (await db.one<Row>('select p.*, c.timezone from pets p join clinics c on c.id=p.clinic_id where p.id=$1', [petId]))! }), uid(c));
}
/** Localiza um registro por id entre as clínicas do tutor; o RLS decide o que existe para ele. */
async function withRow<T>(c: C, sql: string, rowId: string, fn: (db: Db, row: Row) => Promise<T>): Promise<T> {
  for (const clinicId of new Set((await access(c)).map((a) => a.clinic_id))) {
    const r = await inClinic(clinicId, async (db) => { const row = await db.one<Row>(sql, [rowId]); return row ? { v: await fn(db, row) } : null; }, uid(c));
    if (r) return r.v;
  }
  throw notFound();
}
async function eachClinic<T>(c: C, fn: (db: Db, clinicId: string) => Promise<T[]>) {
  const ids = [...new Set((await access(c)).map((a) => a.clinic_id))];
  return (await Promise.all(ids.map((x) => inClinic(x, (db) => fn(db, x), uid(c))))).flat();
}
/** Depois que a transação do tutor termina: tarefas que exigem enxergar a fila inteira da clínica. */
const asClinic = inClinic;

tutor.get('/eu', async (c) => {
  const a = await access(c);
  const clinics = await root.all<Row>('select id, slug, name, phone, whatsapp, address, brand_color, logo_file_id is not null has_logo, timezone from clinics where id = any($1)', [[...new Set(a.map((x) => x.clinic_id))]]);
  const pets = await eachClinic(c, (db, cl) => db.all<Row>(`select p.id, p.clinic_id, p.name, p.species, p.breed, p.sex, p.neutered, p.birth_date, p.color, p.microchip, p.allergies, p.photo_file_id, p.deceased_at,
      (select kg from weights w where w.pet_id=p.id order by measured_on desc, created_at desc limit 1) weight_kg,
      (select h.id from hospitalizations h where h.pet_id=p.id and h.discharged_at is null) stay_id
    from pets p where p.clinic_id=$1 order by p.name`, [cl]));
  const u = await root.one<Row>('select phone from users where id=$1', [uid(c)]);
  return c.json({
    user: { id: uid(c), name: c.var.session.name, email: c.var.session.email, phone: u!.phone },
    clinics: clinics.map((k) => ({ ...k, owner: a.some((x) => x.clinic_id === k.id && x.tutor_id) })),
    pets: pets.map((p) => ({ ...p, owner: a.some((x) => x.pet_id === p.id && x.owner) })),
    unread: (await root.one<Row>('select count(*)::int n from notifications where user_id=$1 and read_at is null', [uid(c)]))!.n,
  });
});

tutor.get('/inicio', async (c) => {
  const r = await eachClinic(c, async (db) => [{
    appointments: await Q.appointments(db, `a.status in ('agendado','confirmado','em_espera','em_atendimento') and a.ends_at > now()`, []),
    followups: await Q.followups(db, 'f.sent_at is not null and f.answered_at is null', []),
    offers: await offers(db), doses: await doses(db, `d.due_at between now() - interval '12 hours' and now() + interval '14 hours'`),
    stays: await Q.stays(db, 'h.discharged_at is null', []), quotes: (await Q.quotes(db, `q.status='enviado'`, [])).filter((q) => !q.expired),
  }]);
  const all = <K extends keyof (typeof r)[number]>(k: K) => r.flatMap((x) => x[k] as Row[]);
  const by = (k: string) => (a: Row, b: Row) => +new Date(a[k]) - +new Date(b[k]);
  return c.json({ appointments: all('appointments').sort(by('starts_at')), followups: all('followups'), offers: all('offers'), doses: all('doses').sort(by('due_at')), stays: all('stays'), quotes: all('quotes') });
});

// ── Animais ──
tutor.post('/pets', async (c) => {
  const b = await body(c, petSchema.extend({ clinic_id: id }));
  const a = (await access(c)).find((x) => x.clinic_id === b.clinic_id && x.tutor_id);
  if (!a) throw new Fail(403, 'Você ainda não tem cadastro nesta clínica.', 'permissao');
  return c.json(await inClinic(b.clinic_id, async (db) => {
    const r = crypto.randomUUID();
    await db.insert('pets', { ...b, id: r, tutor_id: a.tutor_id });
    await task(db, { clinic_id: b.clinic_id, pet_id: r, kind: 'cadastro', title: `${c.var.session.name} cadastrou ${b.name}`, detail: 'Confira os dados na próxima visita.' });
    return { id: r };
  }, uid(c)), 201);
});
tutor.patch('/pets/:id', async (c) => { const b = await body(c, petSchema.pick({ name: true, breed: true, color: true, birth_date: true, neutered: true, sex: true }).partial()); await withPet(c, param(c), (db) => db.update('pets', { id: param(c) }, b), true); return c.json({}); });
tutor.post('/pets/:id/foto', async (c) => {
  const f = await readUpload(c, 'foto');
  await withPet(c, param(c), async (db, a) => db.run('update pets set photo_file_id=$2 where id=$1', [param(c), await saveFile(db, { ...f, clinic_id: a.clinic_id, pet_id: param(c), created_by: uid(c) })]), true);
  return c.json({}, 201);
});
tutor.get('/pets/:id', async (c) => c.json(await withPet(c, param(c), async (db, a) => {
  const p = param(c);
  return {
    records: await Q.records(db, p, false), prescriptions: await Q.prescriptions(db, p), vaccinations: await Q.vaccinations(db, p), weights: await Q.weights(db, p), exams: await Q.exams(db, p),
    stays: await Q.stays(db, 'h.pet_id=$1', [p]),
    passport: a.owner ? (await db.one('select token, active, show_phone from passports where pet_id=$1', [p])) ?? null : null,
    caregivers: await db.all('select g.user_id, u.name, g.created_at from pet_caregivers g join users u on u.id=g.user_id where g.pet_id=$1 order by u.name', [p]),
  };
})));
tutor.post('/pets/:id/pesos', async (c) => {
  const b = await body(c, z.object({ kg: z.number({ error: 'Informe o peso.' }).positive('Informe o peso.').max(1500), measured_on: date }));
  await withPet(c, param(c), (db, a) => db.insert('weights', { ...b, clinic_id: a.clinic_id, pet_id: param(c), source: 'tutor', created_by: uid(c) }));
  return c.json({}, 201);
});
tutor.get('/pets/:id/arquivos/:file', (c) => withPet(c, param(c), async (db) => {
  const f = await db.one('select 1 from files f where f.id=$1 and f.pet_id=$2 and (f.kind=\'foto\' or exists (select 1 from exams e where e.file_id=f.id))', [param(c, 'file'), param(c)]);
  if (!f) throw notFound('Arquivo');
  return sendFile(c, db, param(c, 'file'));
}));

// ── Família ──
tutor.post('/pets/:id/familia', async (c) => {
  const token = newToken();
  const r = await withPet(c, param(c), async (_, a) => ({ clinic: a.clinic_id, pet: a.pet.name }), true);
  await root.run(`insert into invites (token_hash, kind, clinic_id, pet_ids, created_by, expires_at) values ($1,'familiar',$2,$3,$4, now() + interval '3 days')`, [tokenHash(token), r.clinic, [param(c)], uid(c)]);
  return c.json({ url: `${env.PUBLIC_URL}/app/convite/${token}`, pet: r.pet }, 201);
});
tutor.delete('/pets/:id/familia/:user', async (c) => {
  const target = param(c, 'user');
  await withPet(c, param(c), async (db, a) => {
    if (!a.owner && target !== uid(c)) throw new Fail(403, 'Somente o tutor titular pode remover familiares.', 'permissao');
    await db.run('delete from pet_caregivers where pet_id=$1 and user_id=$2', [param(c), target]);
  });
  return c.json({});
});

// ── Passaporte ──
tutor.put('/pets/:id/passaporte', async (c) => {
  const b = await body(c, z.object({ active: z.boolean(), show_phone: z.boolean(), renew: z.boolean().default(false) }));
  return c.json(await withPet(c, param(c), (db, a) => db.one(`insert into passports (pet_id, clinic_id, token, active, show_phone) values ($1,$2,$3,$4,$5)
    on conflict (pet_id) do update set active=excluded.active, show_phone=excluded.show_phone, token=case when $6 then excluded.token else passports.token end returning token, active, show_phone`,
    [param(c), a.clinic_id, newToken().slice(0, 22), b.active, b.show_phone, b.renew]), true));
});

// ── Agenda ──
const offers = (db: Db) => db.all(`select o.id, o.pet_id, o.starts_at, o.expires_at, p.name pet, s.name service, u.name vet from slot_offers o join waitlist w on w.id=o.waitlist_id join services s on s.id=w.service_id
  join pets p on p.id=o.pet_id join users u on u.id=o.vet_id where o.status='aberta' and o.expires_at > now() order by o.starts_at`);
tutor.get('/agenda', async (c) => {
  const r = await eachClinic(c, async (db) => [{
    appointments: await Q.appointments(db, 'true', [], 'order by a.starts_at desc limit 100'), offers: await offers(db),
    waitlist: await db.all(`select w.id, w.date_from, w.date_to, w.period, p.name pet, s.name service from waitlist w join pets p on p.id=w.pet_id join services s on s.id=w.service_id where w.status='aguardando' order by w.created_at`),
  }]);
  return c.json({ appointments: r.flatMap((x) => x.appointments).sort((a, b) => +b.starts_at - +a.starts_at), offers: r.flatMap((x) => x.offers), waitlist: r.flatMap((x) => x.waitlist) });
});
tutor.get('/pets/:id/servicos', async (c) => c.json(await withPet(c, param(c), async (db, a) => ({
  services: await db.all('select id, name, minutes, price_cents from services where active and online order by name'),
  vets: await db.all('select m.user_id id, u.name from memberships m join users u on u.id=m.user_id where m.clinic_id=$1 and m.active and m.is_vet order by u.name', [a.clinic_id]),
}))));
const online = async (db: Db, serviceId: string) => { if (!await db.one('select 1 from services where id=$1 and active and online', [serviceId])) throw new Fail(422, 'Este serviço não pode ser agendado pelo app.', 'service_id'); };
tutor.get('/pets/:id/horarios', async (c) => {
  const s = id.safeParse(c.req.query('servico'));
  if (!s.success) return c.json([]);
  const day = queryDate(c, 'dia');
  const v = id.safeParse(c.req.query('vet'));
  return c.json(await withPet(c, param(c), async (db) => { await online(db, s.data); return freeSlots(db, s.data, day, v.success ? v.data : null); }));
});
tutor.post('/pets/:id/agendar', async (c) => {
  const b = await body(c, z.object({ service_id: id, vet_id: id, starts_at: instant, reason: opt(300) }));
  await withPet(c, param(c), async (db, a) => {
    if (a.pet.deceased_at) throw new Fail(422, 'Não é possível agendar para este animal.');
    await online(db, b.service_id);
    const day = await db.one<Row>(`select ($1::timestamptz at time zone $2)::date d`, [b.starts_at, a.pet.timezone]);
    const free = await freeSlots(db, b.service_id, day!.d, b.vet_id);
    if (!free.some((s) => +s.starts_at === +new Date(b.starts_at))) throw taken();
    const open = await db.one<Row>(`select count(*)::int n from appointments where pet_id=$1 and status in ('agendado','confirmado') and starts_at > now()`, [a.pet.id]);
    if (open!.n >= 5) throw new Fail(409, 'Este animal já tem 5 horários marcados. Fale com a clínica para marcar mais.');
    await book(db, { ...b, clinic_id: a.clinic_id, pet_id: a.pet.id, origin: 'app', created_by: uid(c) });
    await task(db, { clinic_id: a.clinic_id, pet_id: a.pet.id, kind: 'agendamento', title: `${a.pet.name} agendado pelo app`, detail: `${when(b.starts_at, a.pet.timezone)}${b.reason ? `. ${b.reason}` : ''}` });
  });
  return c.json({}, 201);
});
const APPT = 'select a.*, p.name pet, c.timezone from appointments a join pets p on p.id=a.pet_id join clinics c on c.id=a.clinic_id where a.id=$1';
tutor.post('/agenda/:id/confirmar', async (c) => {
  await withRow(c, APPT, param(c), async (db, a) => { if (!await db.run(`update appointments set status='confirmado' where id=$1 and status='agendado' and starts_at > now()`, [a.id]) && a.status !== 'confirmado') throw new Fail(409, 'Este atendimento não pode mais ser confirmado.'); });
  return c.json({});
});
tutor.post('/agenda/:id/cancelar', async (c) => {
  const b = await body(c, z.object({ reason: opt(300) }));
  const a = await withRow(c, APPT, param(c), async (db, a) => {
    if (+a.starts_at < Date.now()) throw new Fail(409, 'Este atendimento não pode mais ser cancelado.');
    await cancelAppointment(db, a, b.reason ?? null);
    await task(db, { clinic_id: a.clinic_id, pet_id: a.pet_id, kind: 'agendamento', title: `${a.pet}: atendimento cancelado pelo tutor`, detail: `${when(a.starts_at, a.timezone)}${b.reason ? `. ${b.reason}` : ''}` });
    return a;
  });
  if (!a.squeeze_in) await asClinic(a.clinic_id, (db) => offerSlot(db, a as any));
  return c.json({});
});
tutor.post('/lista-espera', async (c) => {
  const b = await body(c, waitSchema);
  await withPet(c, b.pet_id, async (db, a) => {
    await online(db, b.service_id);
    if (await db.one(`select 1 from waitlist where pet_id=$1 and service_id=$2 and status='aguardando'`, [b.pet_id, b.service_id])) throw new Fail(409, `${a.pet.name} já está na lista de espera deste serviço.`);
    await db.insert('waitlist', { ...b, clinic_id: a.clinic_id, created_by: uid(c) });
  });
  return c.json({}, 201);
});
const nextInLine = (o: Row) => asClinic(o.clinic_id, (db) => offerSlot(db, { ...o, ends_at: o.slot_ends_at } as any));
tutor.delete('/lista-espera/:id', async (c) => {
  const o = await withRow(c, 'select * from waitlist where id=$1', param(c), async (db, w) => {
    await db.run(`update waitlist set status='removido' where id=$1 and status='aguardando'`, [w.id]);
    return (await db.one<Row>(`update slot_offers set status='recusada' where waitlist_id=$1 and status='aberta' returning *`, [w.id])) ?? null;
  });
  if (o) await nextInLine(o);
  return c.json({});
});
tutor.post('/ofertas/:id', async (c) => {
  const b = await body(c, z.object({ accept: z.boolean() }));
  const o = await withRow(c, 'select o.*, w.service_id, p.name pet, c.timezone from slot_offers o join waitlist w on w.id=o.waitlist_id join pets p on p.id=o.pet_id join clinics c on c.id=o.clinic_id where o.id=$1', param(c), async (db, o) => {
    const n = await db.run(`update slot_offers set status=$2 where id=$1 and status='aberta' and expires_at > now()`, [o.id, b.accept ? 'aceita' : 'recusada']);
    if (!n) throw new Fail(409, 'O prazo desta vaga terminou. Você continua na lista de espera.', 'oferta');
    if (b.accept) {
      await db.run(`update waitlist set status='atendido' where id=$1`, [o.waitlist_id]);
      await book(db, { clinic_id: o.clinic_id, pet_id: o.pet_id, service_id: o.service_id, vet_id: o.vet_id, starts_at: o.starts_at, origin: 'lista_espera', created_by: uid(c), status: 'confirmado' });
      await task(db, { clinic_id: o.clinic_id, pet_id: o.pet_id, kind: 'lista_espera', title: `Vaga preenchida por ${o.pet}`, detail: `${when(o.starts_at, o.timezone)}, pela lista de espera.` });
    }
    return o;
  });
  if (!b.accept) await nextInLine(o);
  return c.json({});
});

// ── Cuidados ──
const doses = (db: Db, where: string, p: unknown[] = []) => db.all(`select d.id, d.pet_id, d.due_at, d.given_at, d.note, d.given_by, u.name given_by_name, i.medication, i.dose, i.route, i.instructions, i.every_hours, p.name pet
  from doses d join prescription_items i on i.id=d.item_id join prescriptions r on r.id=i.prescription_id join pets p on p.id=d.pet_id left join users u on u.id=d.given_by
  where (r.status='ativa' or d.given_at is not null) and ${where} order by d.due_at limit 300`, p);
tutor.get('/cuidados', async (c) => {
  const day = queryDate(c, 'dia');
  const r = await eachClinic(c, async (db, cl) => [{
    doses: await doses(db, `(d.due_at at time zone (select timezone from clinics where id=$1))::date = $2`, [cl, day]),
    treatments: await db.all(`select i.id, i.pet_id, p.name pet, i.medication, i.dose, i.every_hours, i.instructions, count(d.*)::int total, count(d.given_at)::int given, max(d.due_at) ends_at
      from prescription_items i join prescriptions r on r.id=i.prescription_id join pets p on p.id=i.pet_id join doses d on d.item_id=i.id where r.status='ativa' group by i.id, p.name having max(d.due_at) > now() - interval '1 day' order by p.name, i.medication`),
    followups: await Q.followups(db, 'f.sent_at is not null', []),
  }]);
  return c.json({ doses: r.flatMap((x) => x.doses).sort((a, b) => +a.due_at - +b.due_at), treatments: r.flatMap((x) => x.treatments), followups: r.flatMap((x) => x.followups) });
});
tutor.post('/doses/:id/administrar', async (c) => {
  const b = await body(c, z.object({ note: opt(200) }));
  return c.json(await withRow(c, `select d.*, i.medication, p.name pet, c.timezone, r.status rx from doses d join prescription_items i on i.id=d.item_id join prescriptions r on r.id=i.prescription_id join pets p on p.id=d.pet_id join clinics c on c.id=d.clinic_id where d.id=$1`, param(c), async (db, d) => {
    if (d.rx !== 'ativa') throw new Fail(409, 'O veterinário suspendeu este tratamento.', 'suspensa');
    if (+d.due_at > Date.now() + 6 * 3600e3) throw new Fail(409, 'Ainda é cedo para registrar esta dose.', 'cedo');
    // O "given_at is null" decide quem chegou primeiro, mesmo com dois celulares ao mesmo tempo.
    const n = await db.run('update doses set given_at=now(), given_by=$2, note=$3 where id=$1 and given_at is null', [d.id, uid(c), b.note ?? null]);
    if (!n) {
      const g = await db.one<Row>('select d.given_at, u.name from doses d left join users u on u.id=d.given_by where d.id=$1', [d.id]);
      throw new Fail(409, `${g!.name ?? 'Alguém'} já registrou esta dose às ${new Intl.DateTimeFormat('pt-BR', { timeZone: d.timezone, hour: '2-digit', minute: '2-digit' }).format(g!.given_at)}. Não administre de novo.`, 'ja_administrada');
    }
    await db.run(`insert into notifications (user_id, clinic_id, pet_id, kind, title, body, link, dedupe) select user_id, app_clinic(), $1, 'medicamento', $2, $3, '/cuidados', $4 from pet_people($1) where user_id <> $5 on conflict do nothing`,
      [d.pet_id, `${first(c)} deu o medicamento de ${d.pet}`, d.medication, `g:${d.id}`, uid(c)]);
    return {};
  }));
});
tutor.post('/doses/:id/desfazer', async (c) => {
  await withRow(c, 'select * from doses where id=$1', param(c), async (db, d) => {
    if (!await db.run(`update doses set given_at=null, given_by=null, note=null where id=$1 and given_by=$2 and given_at > now() - interval '10 minutes'`, [d.id, uid(c)])) throw new Fail(409, 'Só quem registrou pode desfazer, e em até 10 minutos.');
    await db.run('delete from notifications where dedupe=$1', [`g:${d.id}`]);
  });
  return c.json({});
});
tutor.post('/acompanhamentos/:id', async (c) => {
  const b = await body(c, z.object({ answer: z.enum(['melhora', 'igual', 'contato'], 'Escolha uma resposta.'), comment: opt(1000) }));
  await withRow(c, 'select f.*, p.name pet from followups f join pets p on p.id=f.pet_id where f.id=$1 and f.sent_at is not null', param(c), async (db, f) => {
    if (!await db.run('update followups set answer=$2, comment=$3, answered_at=now(), answered_by=$4 where id=$1 and answered_at is null', [f.id, b.answer, b.comment ?? null, uid(c)])) throw new Fail(409, 'Este acompanhamento já foi respondido.');
    // Melhora sem comentário não precisa de ninguém. O resto entra na central de pendências.
    if (b.answer !== 'melhora' || b.comment) await task(db, { clinic_id: f.clinic_id, pet_id: f.pet_id, kind: 'acompanhamento', urgent: b.answer === 'contato',
      title: b.answer === 'contato' ? `${c.var.session.name} quer falar sobre ${f.pet}` : b.answer === 'igual' ? `${f.pet} continua igual` : `${f.pet} melhorou, com observação`, detail: b.comment ?? `Resposta à pergunta: ${f.question}` });
  });
  return c.json({});
});

// ── Financeiro (somente titular, garantido também pelo RLS) ──
tutor.get('/financeiro', async (c) => {
  const r = await eachClinic(c, async (db) => [{ quotes: await Q.quotes(db, `q.status <> 'cancelado'`, []), charges: await Q.charges(db, 'true', []) }]);
  return c.json({ quotes: r.flatMap((x) => x.quotes), charges: r.flatMap((x) => x.charges) });
});
tutor.post('/orcamentos/:id', async (c) => {
  const b = await body(c, z.object({ approve: z.boolean(), note: opt(500) }));
  await withRow(c, `select q.*, p.name pet, q.valid_until < (now() at time zone c.timezone)::date expired, (now() at time zone c.timezone)::date today from quotes q join pets p on p.id=q.pet_id join clinics c on c.id=q.clinic_id where q.id=$1`, param(c), async (db, q) => {
    if (q.expired) throw new Fail(409, 'A validade deste orçamento terminou. Peça uma atualização à clínica.', 'vencido');
    if (!await db.run(`update quotes set status=$2, decided_by=$3, decided_at=now(), decision_note=$4 where id=$1 and status='enviado'`, [q.id, b.approve ? 'aprovado' : 'recusado', uid(c), b.note ?? null])) throw new Fail(409, 'Este orçamento já foi respondido ou cancelado.');
    if (b.approve && q.total_cents > 0) await db.insert('charges', { clinic_id: q.clinic_id, pet_id: q.pet_id, quote_id: q.id, description: q.title, amount_cents: q.total_cents, due_on: q.today });
    await task(db, { clinic_id: q.clinic_id, pet_id: q.pet_id, kind: 'orcamento', urgent: b.approve, title: `Orçamento de ${q.pet} ${b.approve ? 'aprovado' : 'recusado'}`, detail: `${q.title}, ${money(q.total_cents)}${b.note ? `. ${b.note}` : ''}` });
  });
  return c.json({});
});

// ── Avisos ──
tutor.get('/avisos', async (c) => c.json(await root.all('select id, pet_id, kind, title, body, link, read_at, created_at from notifications where user_id=$1 order by created_at desc limit 60', [uid(c)])));
tutor.post('/avisos/lidos', async (c) => { await root.run('update notifications set read_at=now() where user_id=$1 and read_at is null', [uid(c)]); return c.json({}); });

// ── Conta e privacidade ──
tutor.patch('/conta', async (c) => { const b = await body(c, z.object({ name: text(100), phone: opt(20) })); await root.update('users', { id: uid(c) }, b); return c.json({}); });
tutor.get('/exportar', async (c) => {
  const data = await eachClinic(c, async (db, cl) => [{
    clinic: (await db.one<Row>('select name, cnpj, phone, email from clinics where id=$1', [cl])), tutor: await db.one('select name, email, phone, cpf, address from tutors where user_id=$1', [uid(c)]),
    pets: await Promise.resolve(db.all<Row>('select * from pets where clinic_id=$1', [cl])).then(async (ps) => {
      const out = [];
      for (const p of ps) out.push({ ...p, consultas: await Q.records(db, p.id, false), receitas: await Q.prescriptions(db, p.id), vacinas: await Q.vaccinations(db, p.id), pesos: await Q.weights(db, p.id), exames: await Q.exams(db, p.id), internacoes: await Q.stays(db, 'h.pet_id=$1', [p.id]) });
      return out;
    }),
    agendamentos: await Q.appointments(db, 'true', []), orcamentos: await Q.quotes(db, 'true', []), cobrancas: await Q.charges(db, 'true', []),
  }]);
  c.header('content-disposition', 'attachment; filename="meus-dados.json"');
  return c.json({ gerado_em: new Date(), conta: { name: c.var.session.name, email: c.var.session.email }, clinicas: data });
});
tutor.post('/solicitacoes', async (c) => {
  const b = await body(c, z.object({ kind: z.enum(['prontuario', 'exclusao']), clinic_id: id, password: z.string().max(200) }));
  await throttle(`sol:${uid(c)}`, 10, 60);
  const u = await root.one<Row>('select password_hash from users where id=$1', [uid(c)]);
  if (!await verifyPassword(b.password, u!.password_hash)) throw new Fail(422, 'Senha incorreta.', 'password');
  if (!(await access(c)).some((a) => a.clinic_id === b.clinic_id && a.tutor_id)) throw notFound('Clínica');
  await inClinic(b.clinic_id, (db) => task(db, { clinic_id: b.clinic_id, kind: 'privacidade', urgent: true,
    title: b.kind === 'prontuario' ? `${c.var.session.name} pediu cópia do prontuário` : `${c.var.session.name} pediu a exclusão dos dados`,
    detail: b.kind === 'prontuario' ? 'Prazo de entrega: 5 dias úteis (Resolução CFMV 1.653/2025). Identidade confirmada por senha. Registre o comprovante de entrega.' : 'Avalie com o responsável pela privacidade quais registros a clínica precisa manter por obrigação legal.' }), uid(c));
  return c.json({}, 201);
});
