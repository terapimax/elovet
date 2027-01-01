import { Hono } from 'hono';
import { inClinic, root } from '../db.ts';
import { sendFile } from '../files.ts';
import { notFound } from '../http.ts';
import { clientIp, throttle } from '../auth.ts';

export const pub = new Hono();
pub.get('/clinica/:slug', async (c) => {
  const r = await root.one('select name, slug, brand_color, logo_file_id is not null has_logo, phone, whatsapp, address from clinics where slug=$1', [c.req.param('slug')]);
  if (!r) throw notFound('Clínica');
  return c.json(r);
});
pub.get('/clinica/:slug/logo', async (c) => {
  const r = await root.one('select id, logo_file_id from clinics where slug=$1 and logo_file_id is not null', [c.req.param('slug')]);
  if (!r) throw notFound('Logotipo');
  return inClinic(r.id, (db) => sendFile(c, db, r.logo_file_id));
});
const passport = async (token: string) => {
  const p = await root.one('select * from passports where token=$1 and active', [token]);
  if (!p) throw notFound('Passaporte');
  return p;
};
pub.get('/passaporte/:token', async (c) => {
  await throttle(`pass:${clientIp(c)}`, 120, 10);
  const p = await passport(c.req.param('token'));
  c.header('cache-control', 'no-store');
  return c.json(await inClinic(p.clinic_id, async (db) => ({
    // Somente o que ajuda quem encontrou o animal. Nada do prontuário nem sobrenome ou endereço do tutor.
    pet: await db.one(`select name, species, breed, sex, neutered, birth_date, color, microchip, allergies, photo_file_id is not null has_photo from pets where id=$1`, [p.pet_id]),
    tutor: await db.one(`select split_part(t.name,' ',1) name, case when $2 then t.phone end phone from tutors t join pets p on p.tutor_id=t.id where p.id=$1`, [p.pet_id, p.show_phone]),
    vaccines: await db.all(`select distinct on (lower(vaccine)) vaccine, applied_on, next_due_on from vaccinations where pet_id=$1 order by lower(vaccine), applied_on desc`, [p.pet_id]),
    clinic: await db.one('select name, slug, phone, brand_color, logo_file_id is not null has_logo from clinics where id=$1', [p.clinic_id]),
  })));
});
pub.get('/passaporte/:token/foto', async (c) => {
  const p = await passport(c.req.param('token'));
  return inClinic(p.clinic_id, async (db) => {
    const r = await db.one('select photo_file_id id from pets where id=$1 and photo_file_id is not null', [p.pet_id]);
    if (!r) throw notFound('Foto');
    return sendFile(c, db, r.id);
  });
});
