import type { Context } from 'hono';
import { z } from 'zod';

export type Session = { user_id: string; scope: 'clinica' | 'tutor'; clinic_id: string | null; name: string; email: string };
export type Staff = { role: 'admin' | 'veterinario' | 'recepcao' | 'auxiliar'; is_vet: boolean; timezone: string };
export type Env = { Variables: { session: Session; staff: Staff } };

export class Fail extends Error {
  status: number; code: string;
  constructor(status: number, message: string, code = 'erro') { super(message); this.status = status; this.code = code; }
}
export const notFound = (what = 'Registro') => new Fail(404, `${what} não encontrado.`, 'nao_encontrado');

export async function body<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  let raw: unknown;
  try { raw = await c.req.json(); } catch { throw new Fail(400, 'Os dados enviados não puderam ser lidos.'); }
  const r = schema.safeParse(raw);
  if (!r.success) {
    const i = r.error.issues[0]!;
    throw new Fail(422, i.message, String(i.path.join('.')) || 'dados');
  }
  return r.data;
}

// Campos reutilizados. Texto vazio vira null, para o formulário poder limpar um campo.
const req = 'Preencha este campo.';
export const text = (max = 200, msg = req) => z.string({ error: msg }).trim().min(1, msg).max(max, `Use no máximo ${max} caracteres.`);
export const opt = (max = 200) => z.string().trim().max(max, `Use no máximo ${max} caracteres.`).nullish().transform((v) => (v === undefined ? undefined : v || null));
export const id = z.uuid('Escolha uma opção válida.');
export const email = z.string({ error: 'Informe o e-mail.' }).trim().toLowerCase().pipe(z.email('Informe um e-mail válido.').max(200));
export const optEmail = z.union([email, z.literal('').transform(() => null), z.null()]).optional();
export const date = z.iso.date('Informe uma data válida.');
export const optDate = z.union([date, z.literal('').transform(() => null), z.null()]).optional();
export const instant = z.iso.datetime({ offset: true, error: 'Informe data e hora válidas.' });
export const cents = z.number({ error: 'Informe um valor.' }).int().min(0).max(100_000_000);
export const password = z.string({ error: 'Informe a senha.' }).min(10, 'Use uma senha com pelo menos 10 caracteres.').max(200);
export const param = (c: Context, k = 'id') => {
  const r = id.safeParse(c.req.param(k));
  if (!r.success) throw notFound();
  return r.data;
};
export const queryDate = (c: Context, k: string) => {
  const r = date.safeParse(c.req.query(k));
  if (!r.success) throw new Fail(422, 'Informe uma data válida.', k);
  return r.data;
};
