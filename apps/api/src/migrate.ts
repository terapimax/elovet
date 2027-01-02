import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const dir = new URL('../migrations/', import.meta.url);

/** Aplica as migrações como dono do banco e cria o papel restrito usado pela API. */
export async function migrate(ownerUrl: string, appUrl: string) {
  const db = new pg.Client({ connectionString: ownerUrl });
  await db.connect();
  try {
    await db.query('select pg_advisory_lock(727001)');
    const app = new URL(appUrl);
    const role = decodeURIComponent(app.username.split('.')[0]!);
    const password = decodeURIComponent(app.password);
    if (role === decodeURIComponent(new URL(ownerUrl).username.split('.')[0]!))
      throw new Error('DATABASE_URL precisa usar um papel diferente do dono do banco, senão o isolamento entre clínicas é ignorado.');
    const exists = await db.query('select 1 from pg_roles where rolname = $1', [role]);
    if (!exists.rowCount)
      await db.query(`create role ${pg.escapeIdentifier(role)} login nosuperuser nobypassrls nocreatedb nocreaterole password ${pg.escapeLiteral(password)}`);
    else if (process.env.VERCEL) // A senha do dono pode ter sido trocada no painel do banco.
      await db.query(`alter role ${pg.escapeIdentifier(role)} password ${pg.escapeLiteral(password)}`);

    await db.query('create table if not exists schema_migrations (name text primary key, at timestamptz not null default now())');
    const done = new Set((await db.query('select name from schema_migrations')).rows.map((r) => r.name));
    for (const name of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(name)) continue;
      await db.query('begin');
      try {
        await db.query(await readFile(new URL(name, dir), 'utf8'));
        await db.query('insert into schema_migrations (name) values ($1)', [name]);
        await db.query('commit');
        console.log('migração aplicada:', name);
      } catch (e) {
        await db.query('rollback');
        throw e;
      }
    }
    const r = pg.escapeIdentifier(role);
    await db.query(`grant usage on schema public to ${r};
      grant select, insert, update, delete on all tables in schema public to ${r};
      grant usage on all sequences in schema public to ${r};
      revoke all on schema_migrations from ${r};
      revoke update, delete on audit_log, record_addenda from ${r};
      revoke execute on all functions in schema public from public;
      grant execute on all functions in schema public to ${r}`);
  } finally {
    await db.end();
  }
}

if (import.meta.main ?? process.argv[1]?.endsWith('migrate.ts')) {
  const { env } = await import('./env.ts');
  await migrate(env.MIGRATION_DATABASE_URL, env.DATABASE_URL);
}
