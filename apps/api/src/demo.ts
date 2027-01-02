// Demonstração sem banco hospedado: a mesma API e as mesmas regras, sobre um PostgreSQL embutido em memória (PGlite).
// Cada instância começa da mesma cópia de dados fictícios. O que for alterado some quando a instância reinicia.
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const demoDay = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());

/** Abre o banco embutido em um soquete local e devolve o endereço para o cliente pg. */
export async function openEmbedded(snapshot?: Blob) {
  const db = await PGlite.create({ extensions: { btree_gist }, loadDataDir: snapshot });
  const dir = mkdtempSync(join(tmpdir(), 'elovet-'));
  const server = new PGLiteSocketServer({ db, path: join(dir, '.s.PGSQL.5432') });
  await server.start();
  const url = (user: string) => `postgres://${user}:demo@localhost/postgres?host=${encodeURIComponent(dir)}&port=5432`;
  return { db, server, url };
}

/** Carrega a cópia feita na publicação e deixa a API pronta para usá-la, já com o papel restrito. */
export async function startDemo(snapshot: Uint8Array<ArrayBuffer>, seededOn: string) {
  const { db, url } = await openEmbedded(new Blob([snapshot]));
  let day = demoDay();
  const diff = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
  await shiftDays(db, diff(day, seededOn));
  await db.exec('set role elovet_app');
  // Uma conexão só: o PostgreSQL embutido tem uma única sessão.
  Object.assign(process.env, { DATABASE_URL: url('elovet_app'), DB_POOL_MAX: '1', ELOVET_DEMO: '1' });
  const { pool } = await import('./db.ts');
  /** Na virada do dia, avança as datas. Segurar a única conexão garante que nada mais está rodando. */
  return async () => {
    const now = demoDay();
    if (now === day) return;
    const c = await pool.connect();
    try {
      if (now === day) return;
      const n = diff(now, day);
      day = now;
      await db.exec('reset role');
      await shiftDays(db, n);
    } finally { await db.exec('set role elovet_app'); c.release(); }
  };
}

/** Traz as datas da cópia para hoje, para a agenda e as doses do dia nunca ficarem velhas. */
export async function shiftDays(db: PGlite, days: number) {
  if (!days) return;
  await db.transaction(async (t) => {
    await t.exec('set local session_replication_role = replica');
    const cols = (await t.query<{ rel: string; sets: string }>(
      `select quote_ident(c.table_name) rel, string_agg(format('%1$I = (%1$I + $1 * interval ''1 day'')::%2$s', c.column_name, c.data_type), ', ') sets
       from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
       where c.table_schema='public' and t.table_type='BASE TABLE' and c.data_type in ('date','timestamp with time zone') and c.column_name <> 'birth_date' and c.is_generated='NEVER'
       group by 1`)).rows;
    // Duas passadas, indo longe e voltando: somar direto faria uma linha esbarrar na vizinha ainda não alterada
    // (a dose das 8h de hoje com a de amanhã, por exemplo) e violar a unicidade.
    const far = 36_500;
    for (const n of [days + far, -far]) for (const c of cols) await t.query(`update ${c.rel} set ${c.sets}`, [n]);
  });
}
