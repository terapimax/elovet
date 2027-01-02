import { expect, test } from 'vitest';
import { openEmbedded, shiftDays } from '../src/demo.ts';
import { migrate } from '../src/migrate.ts';

test('demonstração: avança as datas sem perder as regras do banco', async () => {
  const { db, server, url } = await openEmbedded();
  await migrate(url('postgres'), url('elovet_app'));
  await db.exec('create table datas (birth_date date, dia date unique, hora timestamptz unique)');
  await db.exec(`insert into datas values ('2020-01-01', '2027-01-02', '2027-01-02 09:00-03'), (null, '2027-01-03', '2027-01-03 09:00-03'), (null, '2027-01-04', '2027-01-04 09:00-03')`);
  const rules = async () => (await db.query(`select conname, pg_get_constraintdef(oid) def from pg_constraint where contype='x' order by 1`)).rows;
  const before = await rules();
  await shiftDays(db, 3);
  expect(before).toHaveLength(2);
  expect(await rules()).toEqual(before);
  const r = (await db.query(`select birth_date::text b, dia::text d, hora = '2027-01-05 09:00-03' h from datas order by dia`)).rows[0];
  expect(r).toEqual({ b: '2020-01-01', d: '2027-01-05', h: true });
  await server.stop(); await db.close();
});
