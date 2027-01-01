import pg from 'pg';
const u = new URL(process.env.MIGRATION_DATABASE_URL); const name = u.pathname.slice(1);
if (!name.endsWith('_e2e')) throw new Error('O banco de e2e precisa terminar em _e2e.');
u.pathname = '/postgres'; const db = new pg.Client({ connectionString: u.href }); await db.connect();
await db.query(`drop database if exists ${name} with (force)`); await db.query(`create database ${name}`); await db.end();
const { migrate } = await import('../apps/api/src/migrate.ts'); await migrate(process.env.MIGRATION_DATABASE_URL, process.env.DATABASE_URL);
await import('../apps/api/src/server.ts');
