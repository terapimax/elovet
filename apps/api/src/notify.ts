import type { Db } from './db.ts';

export const when = (d: Date | string, tz: string) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: tz, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(d));
export const money = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

type Note = { kind: string; title: string; body?: string; link?: string; dedupe?: string; ownerOnly?: boolean };
/** Avisa tutor e familiares do animal. O dedupe impede repetir o mesmo aviso. */
export const notifyPet = (db: Db, petId: string, n: Note) => db.run(
  `insert into notifications (user_id, clinic_id, pet_id, kind, title, body, link, dedupe)
   select user_id, app_clinic(), $1, $2, $3, $4, $5, $6 from pet_people($1) where owner or not $7 on conflict do nothing`,
  [petId, n.kind, n.title, n.body ?? null, n.link ?? null, n.dedupe ?? null, n.ownerOnly ?? false]);

export const task = (db: Db, t: { clinic_id: string; pet_id?: string | null; kind: string; title: string; detail?: string | null; urgent?: boolean }) => db.insert('tasks', t);

export const audit = (db: Db, clinicId: string, userId: string, action: string, entity: string, entityId?: string) =>
  db.insert('audit_log', { clinic_id: clinicId, user_id: userId, action, entity, entity_id: entityId });
