import { inClinic, root, type Row } from './db.ts';
import { notifyPet, when } from './notify.ts';
import { rotateOffers } from './schedule.ts';

/** Rotina periódica. Pode rodar em paralelo e ser repetida sem duplicar avisos. */
export async function tick() {
  await root.run(`delete from sessions where expires_at < now()`);
  await root.run(`delete from auth_attempts where at < now() - interval '1 day'`);
  for (const c of await root.all<{ id: string; timezone: string }>('select id, timezone from clinics')) {
    try {
      await inClinic(c.id, async (db) => {
        await rotateOffers(db);
        for (const f of await db.all<Row>(`update followups f set sent_at=now() from pets p where p.id=f.pet_id and f.sent_at is null and f.scheduled_at <= now() returning f.id, f.pet_id, p.name pet`))
          await notifyPet(db, f.pet_id, { kind: 'acompanhamento', title: `Como ${f.pet} está hoje?`, body: 'A equipe da clínica gostaria de saber. Leva menos de um minuto.', link: '/', dedupe: `f:${f.id}` });
        for (const d of await db.all<Row>(`select d.id, d.pet_id, d.due_at, i.medication, i.dose, p.name pet from doses d join prescription_items i on i.id=d.item_id join prescriptions r on r.id=i.prescription_id join pets p on p.id=d.pet_id
            where d.given_at is null and r.status='ativa' and d.due_at between now() - interval '30 min' and now() + interval '5 min'`))
          await notifyPet(db, d.pet_id, { kind: 'medicamento', title: `Hora do medicamento de ${d.pet}`, body: `${d.medication}, ${d.dose}`, link: '/cuidados', dedupe: `d:${d.id}` });
        for (const a of await db.all<Row>(`select a.id, a.pet_id, a.starts_at, p.name pet, s.name service from appointments a join pets p on p.id=a.pet_id join services s on s.id=a.service_id
            where a.status='agendado' and a.starts_at between now() and now() + interval '24 hours'`))
          await notifyPet(db, a.pet_id, { kind: 'confirmacao', title: `Confirme a presença de ${a.pet}`, body: `${a.service}, ${when(a.starts_at, c.timezone)}`, link: '/agenda', dedupe: `a:${a.id}:${+a.starts_at}` });
        for (const v of await db.all<Row>(`select distinct on (v.pet_id, lower(v.vaccine)) v.id, v.pet_id, v.vaccine, v.next_due_on, p.name pet from vaccinations v join pets p on p.id=v.pet_id
            where p.deceased_at is null order by v.pet_id, lower(v.vaccine), v.applied_on desc`))
          if (v.next_due_on && new Date(v.next_due_on).getTime() < Date.now() + 15 * 864e5)
            await notifyPet(db, v.pet_id, { kind: 'vacina', title: `Reforço de vacina de ${v.pet}`, body: `${v.vaccine}: previsto para ${v.next_due_on.split('-').reverse().join('/')}`, link: `/pets/${v.pet_id}/vacinas`, dedupe: `v:${v.id}` });
      });
    } catch (e) { console.error('rotina falhou na clínica', c.id, e); }
  }
}
