import type { Db, Row } from './db.ts';
import { Fail } from './http.ts';
import { notifyPet, task, when } from './notify.ts';

export type Slot = { vet_id: string; vet_name: string; starts_at: Date };

/** Horários livres de um dia, no fuso da clínica, já descontados agenda e ofertas em aberto. */
export function freeSlots(db: Db, serviceId: string, day: string, vetId?: string | null) {
  return db.all<Slot>(`
    with cl as (select hours, timezone tz from clinics where id = app_clinic()),
    sv as (select make_interval(mins => minutes) dur from services where id = $1 and active),
    win as (select (($2::date + (e->>0)::time) at time zone tz) a, (($2::date + (e->>1)::time) at time zone tz) b
            from cl, jsonb_array_elements(coalesce(hours -> extract(dow from $2::date)::int::text, '[]')) e),
    busy as materialized (select * from busy_ranges((select min(a) from win), (select max(b) from win)))
    select m.user_id vet_id, u.name vet_name, s starts_at
    from memberships m join users u on u.id = m.user_id, sv, win,
      lateral generate_series(a, b - dur, interval '30 min') s
    where m.clinic_id = app_clinic() and m.active and m.is_vet and ($3::uuid is null or m.user_id = $3)
      and s > now() + interval '30 min'
      and not exists (select 1 from busy where busy.vet_id = m.user_id and busy.during && tstzrange(s, s + dur))
    order by s, u.name`, [serviceId, day, vetId ?? null]);
}

export async function book(db: Db, a: { clinic_id: string; pet_id: string; service_id: string; vet_id: string; starts_at: string | Date;
  reason?: string | null; squeeze_in?: boolean; origin: string; created_by: string; status?: string }) {
  const s = await db.one<{ minutes: number }>('select minutes from services where id=$1 and active', [a.service_id]);
  if (!s) throw new Fail(422, 'Este serviço não está disponível.', 'service_id');
  const vet = await db.one('select 1 from memberships where clinic_id=$1 and user_id=$2 and active and is_vet', [a.clinic_id, a.vet_id]);
  if (!vet) throw new Fail(422, 'Escolha um veterinário da equipe.', 'vet_id');
  const starts = new Date(a.starts_at);
  const ends = new Date(starts.getTime() + s.minutes * 60000);
  if (!a.squeeze_in) {
    // Um horário oferecido à lista de espera fica reservado até a resposta.
    const held = await db.one(`select 1 from busy_ranges($1,$2) where vet_id=$3`, [starts, ends, a.vet_id]);
    if (held) throw taken();
  }
  return (await db.insert('appointments', { ...a, starts_at: starts, ends_at: ends }, 'id'))!.id as string;
}
export const taken = () => new Fail(409, 'Este horário acabou de ser ocupado. Escolha outro.', 'horario');

/** Oferece uma vaga aberta ao próximo da fila que caiba nela. Roda no contexto da clínica, sem tutor. */
export async function offerSlot(db: Db, slot: { clinic_id: string; vet_id: string; starts_at: Date; ends_at: Date }): Promise<boolean> {
  if (slot.starts_at.getTime() < Date.now() + 30 * 60000) return false;
  const next = await db.one<Row>(`
    select w.*, sv.name service, sv.minutes, p.name pet, c.offer_minutes, c.timezone
    from waitlist w join services sv on sv.id=w.service_id join pets p on p.id=w.pet_id join clinics c on c.id=w.clinic_id
    where w.status='aguardando' and (w.vet_id is null or w.vet_id=$1)
      and ($2::timestamptz at time zone c.timezone)::date between w.date_from and w.date_to
      and (w.period='qualquer' or (w.period='manha') = (extract(hour from $2::timestamptz at time zone c.timezone) < 12))
      and $2::timestamptz + make_interval(mins => sv.minutes) <= $3
      and not exists (select 1 from slot_offers o where o.waitlist_id=w.id and (o.status='aberta' or (o.starts_at=$2 and o.vet_id=$1)))
    order by w.created_at limit 1 for update of w skip locked`, [slot.vet_id, slot.starts_at, slot.ends_at]);
  if (!next) return false;
  const ends = new Date(slot.starts_at.getTime() + next.minutes * 60000);
  const busy = await db.one('select 1 from busy_ranges($1,$2) where vet_id=$3', [slot.starts_at, ends, slot.vet_id]);
  if (busy) return false;
  await db.insert('slot_offers', { clinic_id: slot.clinic_id, waitlist_id: next.id, pet_id: next.pet_id, vet_id: slot.vet_id, starts_at: slot.starts_at,
    ends_at: ends, slot_ends_at: slot.ends_at, expires_at: new Date(Math.min(Date.now() + next.offer_minutes * 60000, slot.starts_at.getTime() - 15 * 60000)) });
  await notifyPet(db, next.pet_id, { kind: 'vaga', title: `Surgiu uma vaga para ${next.pet}`, body: `${next.service}, ${when(slot.starts_at, next.timezone)}. Responda para garantir o horário.`, link: '/agenda' });
  return true;
}

export async function cancelAppointment(db: Db, a: Row, reason: string | null) {
  const n = await db.run(`update appointments set status='cancelado', cancel_reason=$2 where id=$1 and status in ('agendado','confirmado')`, [a.id, reason]);
  if (!n) throw new Fail(409, 'Este atendimento não pode mais ser cancelado.');
}

/** Encerra ofertas vencidas e passa cada vaga adiante. */
export async function rotateOffers(db: Db) {
  const expired = await db.all<Row>(`update slot_offers set status='expirada' where status='aberta' and expires_at <= now() returning *`);
  for (const o of expired) await offerSlot(db, { clinic_id: o.clinic_id, vet_id: o.vet_id, starts_at: o.starts_at, ends_at: o.slot_ends_at });
  return expired.length;
}
export { task };
