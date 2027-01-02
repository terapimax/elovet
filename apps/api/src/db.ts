import pg from 'pg';
import { env } from './env.ts';

pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number);
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: env.DB_POOL_MAX });
pool.on('error', (e) => console.error('conexão ociosa perdida', e.message));

export type Row = Record<string, any>;
export class Db {
  private c: pg.ClientBase | pg.Pool;
  constructor(c: pg.ClientBase | pg.Pool) { this.c = c; }
  async all<T = Row>(sql: string, p: unknown[] = []): Promise<T[]> { return (await this.c.query(sql, p)).rows as T[]; }
  async one<T = Row>(sql: string, p: unknown[] = []): Promise<T | undefined> { return (await this.all<T>(sql, p))[0]; }
  async run(sql: string, p: unknown[] = []): Promise<number> { return (await this.c.query(sql, p)).rowCount ?? 0; }
  insert(table: string, row: Row, returning = '') {
    const e = Object.entries(row).filter(([, v]) => v !== undefined);
    const sql = `insert into ${table} (${e.map(([k]) => pg.escapeIdentifier(k)).join(',')}) values (${e.map((_, i) => `$${i + 1}`).join(',')})`;
    return this.one(returning ? `${sql} returning ${returning}` : sql, e.map(([, v]) => v));
  }
  /** Atualiza somente as chaves presentes. As chaves vêm sempre de esquemas zod, nunca do corpo cru. */
  update(table: string, where: Row, row: Row) {
    const set = Object.entries(row).filter(([, v]) => v !== undefined);
    if (!set.length) return this.run('select 1');
    const wh = Object.entries(where);
    return this.run(
      `update ${table} set ${set.map(([k], i) => `${pg.escapeIdentifier(k)}=$${i + 1}`).join(',')} where ${wh.map(([k], i) => `${pg.escapeIdentifier(k)}=$${set.length + i + 1}`).join(' and ')}`,
      [...set, ...wh].map(([, v]) => v));
  }
}

/** Impede a API de subir com um papel que ignora o isolamento entre clínicas. */
export async function assertRestrictedRole() {
  const me = (await pool.query('select rolsuper or rolbypassrls as unsafe from pg_roles where rolname = current_user')).rows[0];
  if (!me || me.unsafe) throw new Error('DATABASE_URL usa um papel que ignora o isolamento entre clínicas. Use o papel criado por "npm run migrate".');
}

/** Dados globais: usuários, sessões, convites, vínculos. */
export const root = new Db(pool);

export async function tx<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  let broken: Error | undefined;
  try {
    await c.query('begin');
    const r = await fn(new Db(c));
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback').catch((x) => { broken = x; });
    throw e;
  } finally { c.release(broken); }
}

/** Abre uma transação presa a uma clínica. Com tutorUser, o banco também limita as linhas aos animais dessa pessoa. */
export const inClinic = <T>(clinicId: string, fn: (db: Db) => Promise<T>, tutorUser?: string) =>
  tx(async (db) => {
    await db.run(`select set_config('app.clinic_id', $1, true), set_config('app.tutor_user', $2, true)`, [clinicId, tutorUser ?? '']);
    return fn(db);
  });
