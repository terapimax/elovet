import type { Db } from './db.ts';

// Leituras usadas pelo painel e pelo app. O RLS limita as linhas; as colunas internas só entram com staff=true.
export const appointments = (db: Db, where: string, p: unknown[], tail = 'order by a.starts_at') => db.all(`
  select a.id, a.clinic_id, a.pet_id, a.service_id, a.vet_id, a.starts_at, a.ends_at, a.status, a.squeeze_in, a.origin, a.reason, a.cancel_reason,
    p.name pet, p.species, p.photo_file_id, s.name service, s.price_cents, u.name vet, t.name tutor, t.phone tutor_phone, r.id record_id, r.status record_status
  from appointments a join pets p on p.id=a.pet_id join services s on s.id=a.service_id join users u on u.id=a.vet_id
    left join tutors t on t.id=p.tutor_id left join records r on r.appointment_id=a.id
  where ${where} ${tail}`, p);

export const records = (db: Db, petId: string, staff: boolean) => db.all(`
  select r.id, r.status, r.appointment_id, r.complaint, r.anamnesis, r.exam, r.diagnosis, r.conduct, r.guidance, ${staff ? 'r.internal_notes,' : ''}
    r.weight_kg, r.temperature_c, r.heart_rate, r.resp_rate, r.created_at, r.finalized_at, u.name vet, m.crmv,
    coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'body', d.body, 'author', au.name, 'created_at', d.created_at) order by d.created_at)
      from record_addenda d join users au on au.id=d.author_id where d.record_id=r.id), '[]') addenda
  from records r join users u on u.id=r.vet_id left join memberships m on m.user_id=r.vet_id and m.clinic_id=r.clinic_id
  where r.pet_id=$1 order by r.created_at desc`, [petId]);

export const prescriptions = (db: Db, petId: string) => db.all(`
  select r.id, r.notes, r.status, r.issued_at, r.record_id, u.name vet, m.crmv,
    (select jsonb_agg(jsonb_build_object('id', i.id, 'medication', i.medication, 'dose', i.dose, 'route', i.route, 'every_hours', i.every_hours, 'days', i.days,
      'starts_at', i.starts_at, 'instructions', i.instructions, 'total', (select count(*) from doses d where d.item_id=i.id), 'given', (select count(*) from doses d where d.item_id=i.id and d.given_at is not null),
      'late', (select count(*) from doses d where d.item_id=i.id and d.given_at is null and d.due_at < now() - interval '1 hour')) order by i.position)
      from prescription_items i where i.prescription_id=r.id) items
  from prescriptions r join users u on u.id=r.vet_id left join memberships m on m.user_id=r.vet_id and m.clinic_id=r.clinic_id
  where r.pet_id=$1 order by r.issued_at desc`, [petId]);

export const vaccinations = (db: Db, petId: string) => db.all(`
  select v.id, v.vaccine, v.manufacturer, v.lot, v.lot_expires_on, v.applied_on, v.next_due_on, u.name vet, m.crmv,
    not exists (select 1 from vaccinations n where n.pet_id=v.pet_id and lower(n.vaccine)=lower(v.vaccine) and (n.applied_on, n.created_at) > (v.applied_on, v.created_at)) latest
  from vaccinations v join users u on u.id=v.vet_id left join memberships m on m.user_id=v.vet_id and m.clinic_id=v.clinic_id
  where v.pet_id=$1 order by v.applied_on desc, v.created_at desc`, [petId]);

export const weights = (db: Db, petId: string) => db.all('select id, kg, measured_on, source from weights where pet_id=$1 order by measured_on, created_at', [petId]);

export const exams = (db: Db, petId: string) => db.all(`
  select e.id, e.name, e.status, e.result, e.file_id, e.requested_at, e.released_at, f.name file_name from exams e left join files f on f.id=e.file_id where e.pet_id=$1 order by e.requested_at desc`, [petId]);

export const quotes = (db: Db, where: string, p: unknown[]) => db.all(`
  select q.id, q.pet_id, q.title, q.notes, q.valid_until, q.status, q.total_cents, q.decided_at, q.decision_note, q.created_at, p.name pet, du.name decided_by,
    q.status='enviado' and q.valid_until < (now() at time zone c.timezone)::date expired,
    (select jsonb_agg(jsonb_build_object('description', i.description, 'qty', i.qty, 'unit_cents', i.unit_cents) order by i.position) from quote_items i where i.quote_id=q.id) items
  from quotes q join pets p on p.id=q.pet_id join clinics c on c.id=q.clinic_id left join users du on du.id=q.decided_by where ${where} order by q.created_at desc limit 200`, p);

export const charges = (db: Db, where: string, p: unknown[]) => db.all(`
  select ch.id, ch.pet_id, ch.description, ch.amount_cents, ch.due_on, ch.paid_at, ch.method, ch.created_at, p.name pet, t.name tutor, t.phone tutor_phone,
    ch.paid_at is null and ch.due_on < (now() at time zone c.timezone)::date overdue
  from charges ch join pets p on p.id=ch.pet_id left join tutors t on t.id=p.tutor_id join clinics c on c.id=ch.clinic_id
  where ch.cancelled_at is null and ${where} order by ch.paid_at desc nulls first, ch.due_on limit 300`, p);

export const stays = (db: Db, where: string, p: unknown[]) => db.all(`
  select h.id, h.pet_id, h.bed, h.reason, h.admitted_at, h.discharged_at, h.discharge_notes, p.name pet, p.species, p.photo_file_id, t.name tutor, t.phone tutor_phone,
    coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'condition', b.condition, 'body', b.body, 'published', b.published, 'author', u.name, 'created_at', b.created_at) order by b.created_at desc)
      from bulletins b join users u on u.id=b.author_id where b.hospitalization_id=h.id), '[]') bulletins
  from hospitalizations h join pets p on p.id=h.pet_id left join tutors t on t.id=p.tutor_id where ${where} order by h.discharged_at desc nulls first, h.admitted_at desc limit 100`, p);

export const followups = (db: Db, where: string, p: unknown[]) => db.all(`
  select f.id, f.pet_id, f.question, f.scheduled_at, f.sent_at, f.answer, f.comment, f.answered_at, u.name answered_by, p.name pet
  from followups f join pets p on p.id=f.pet_id left join users u on u.id=f.answered_by where ${where} order by f.scheduled_at desc limit 100`, p);
