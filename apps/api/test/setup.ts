import pg from 'pg';
import { migrate } from '../src/migrate.ts';
export default async function () {
  const owner = process.env.TEST_OWNER_URL ?? 'postgres://elovet_owner@127.0.0.1:54329/elovet_test';
  const u = new URL(owner); const name = u.pathname.slice(1);
  if (!name.endsWith('_test')) throw new Error('O banco de teste precisa terminar em _test, pois é recriado a cada execução.');
  u.pathname = '/postgres';
  const db = new pg.Client({ connectionString: u.href });
  await db.connect();
  await db.query(`drop database if exists ${name} with (force)`);
  await db.query(`create database ${name}`);
  await db.end();
  await migrate(owner, process.env.TEST_DATABASE_URL ?? 'postgres://elovet_app:elovet_dev@127.0.0.1:54329/elovet_test');
}
