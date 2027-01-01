import { app } from '../src/app.ts';
import { inClinic, root } from '../src/db.ts';

export class Client {
  cookie = '';
  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const form = body instanceof FormData;
    const res = await app.request(`/api${path}`, { method, headers: { 'x-elovet': 'web', cookie: this.cookie, ...(body && !form ? { 'content-type': 'application/json' } : {}), ...headers }, body: form ? body : body ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0]!;
    const json = res.headers.get('content-type')?.includes('json') ? await res.json() as any : null;
    return { status: res.status, body: json, res };
  }
  async ok(method: string, path: string, body?: unknown) {
    const r = await this.req(method, path, body);
    if (r.status >= 300) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  }
  get = (p: string) => this.ok('GET', p);
  post = (p: string, b: unknown = {}) => this.ok('POST', p, b);
}
let n = 0;
export const PW = 'senha-bem-longa-1';
export async function newClinic(name: string) {
  const c = new Client(); n++;
  await c.post('/auth/registrar-clinica', { clinic_name: name, name: `Dra. ${name}`, email: `vet${n}@teste.local`, password: PW, is_vet: true, crmv: 'SP 1234', terms: true });
  const me = await c.get('/clinica/eu');
  const services = await c.get('/clinica/servicos');
  return { c, me, id: me.clinic.id as string, slug: me.clinic.slug as string, vet: me.user.id as string, service: services.find((s: any) => s.name === 'Consulta').id as string };
}
export async function newTutor(k: Awaited<ReturnType<typeof newClinic>>, name: string, pet: string) {
  const t = await k.c.post('/clinica/tutores', { name, phone: '11 98888-7777' });
  const p = await k.c.post('/clinica/pacientes', { tutor_id: t.id, name: pet, species: 'cao' });
  const inv = await k.c.post(`/clinica/tutores/${t.id}/convite`);
  const c = new Client(); n++;
  const email = `tutor${n}@teste.local`;
  await c.post(`/auth/convite/${inv.url.split('/').at(-1)}`, { has_account: false, name, email, password: PW, terms: true });
  return { c, tutor: t.id as string, pet: p.id as string, email };
}
/** Próxima segunda-feira, sempre futura. */
export const monday = (weeks = 1) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7 || 7) + 7 * (weeks - 1)); return d.toISOString().slice(0, 10); };
export const at = (day: string, h: string) => `${day}T${h}:00-03:00`;
export { inClinic, root };
