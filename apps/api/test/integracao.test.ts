import { beforeAll, describe, expect, it } from 'vitest';
import { tick } from '../src/jobs.ts';
import { outbox } from '../src/mail.ts';
import { at, Client, inClinic, monday, newClinic, newTutor, PW, root } from './helpers.ts';

let A: Awaited<ReturnType<typeof newClinic>>, B: typeof A;
let marina: Awaited<ReturnType<typeof newTutor>>, rui: typeof marina, outro: typeof marina;
beforeAll(async () => {
  A = await newClinic('Clínica Aurora'); B = await newClinic('Clínica Boreal');
  marina = await newTutor(A, 'Marina Lopes', 'Luna'); rui = await newTutor(A, 'Rui Prado', 'Thor'); outro = await newTutor(B, 'Otto Reis', 'Mel');
});
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const form = (b: Buffer, name: string) => { const f = new FormData(); f.set('arquivo', new File([new Uint8Array(b)], name)); return f; };

describe('autenticação', () => {
  it('recusa senha errada, limita tentativas e exige sessão', async () => {
    const c = new Client();
    for (let i = 0; i < 8; i++) expect((await c.req('POST', '/auth/entrar', { email: 'x@teste.local', password: 'errada', scope: 'tutor' })).status).toBe(401);
    expect((await c.req('POST', '/auth/entrar', { email: 'x@teste.local', password: 'errada', scope: 'tutor' })).status).toBe(429);
    expect((await c.req('GET', '/tutor/eu')).status).toBe(401);
  });
  it('bloqueia gravação sem o cabeçalho anti-CSRF', async () => {
    expect((await marina.c.req('POST', '/tutor/avisos/lidos', {}, { 'x-elovet': '' })).status).toBe(403);
  });
  it('sessão de tutor não abre o painel e tutor não entra como equipe', async () => {
    const token = marina.c.cookie.split('=')[1]!;
    const c = new Client(); c.cookie = `elovet_clinica=${token}`;
    expect((await c.req('GET', '/clinica/painel')).status).toBe(401);
    expect((await new Client().req('POST', '/auth/entrar', { email: marina.email, password: PW, scope: 'clinica' })).status).toBe(403);
  });
  it('app nativo recebe token e usa Bearer', async () => {
    const r = await new Client().req('POST', '/auth/entrar', { email: marina.email, password: PW, scope: 'tutor' }, { 'x-elovet': 'native' });
    expect(r.res.headers.get('set-cookie')).toBeNull();
    expect((await new Client().req('GET', '/tutor/eu', undefined, { authorization: `Bearer ${r.body.token}` })).status).toBe(200);
  });
  it('redefine a senha uma única vez e encerra sessões antigas', async () => {
    const t = await newTutor(A, 'Nina Paz', 'Bob');
    await new Client().post('/auth/esqueci', { email: t.email, scope: 'tutor' });
    const token = outbox.at(-1)!.text.match(/redefinir\/(\S+)/)![1];
    await new Client().post('/auth/redefinir', { token, password: 'outra-senha-longa' });
    expect((await new Client().req('POST', '/auth/redefinir', { token, password: 'outra-senha-longa' })).status).toBe(410);
    expect((await t.c.req('GET', '/tutor/eu')).status).toBe(401);
    await new Client().post('/auth/entrar', { email: t.email, password: 'outra-senha-longa', scope: 'tutor' });
  });
  it('cadastro pelo app não assume um cadastro existente com o mesmo e-mail', async () => {
    await A.c.post('/clinica/tutores', { name: 'Vítima Silva', email: 'vitima@teste.local' });
    const c = new Client();
    await c.post('/auth/registrar-tutor', { slug: A.slug, name: 'Alguém', phone: '11 97777-0000', email: 'vitima@teste.local', password: PW, terms: true });
    expect((await c.get('/tutor/eu')).pets).toEqual([]);
    expect((await A.c.get('/clinica/painel')).tasks.some((t: any) => t.detail?.includes('Vítima Silva'))).toBe(true);
  });
  it('convite funciona uma vez', async () => {
    const t = await A.c.post('/clinica/tutores', { name: 'Caio Melo' });
    const token = (await A.c.post(`/clinica/tutores/${t.id}/convite`)).url.split('/').at(-1);
    const b = { has_account: false, name: 'Caio', email: 'caio@teste.local', password: PW, terms: true };
    await new Client().post(`/auth/convite/${token}`, b);
    expect((await new Client().req('POST', `/auth/convite/${token}`, { ...b, email: 'caio2@teste.local' })).status).toBe(410);
  });
});

describe('isolamento', () => {
  it('uma clínica não enxerga nem referencia dados de outra', async () => {
    expect((await B.c.req('GET', `/clinica/pacientes/${marina.pet}`)).status).toBe(404);
    expect((await B.c.get('/clinica/tutores')).map((t: any) => t.name)).toEqual(['Otto Reis']);
    expect((await B.c.req('POST', '/clinica/pacientes', { tutor_id: marina.tutor, name: 'X', species: 'cao' })).status).toBe(422);
    expect((await B.c.req('POST', `/clinica/pacientes/${marina.pet}/pesos`, { kg: 3, measured_on: '2026-01-01' })).status).toBe(422);
  });
  it('o banco nega tudo sem contexto e limita o tutor aos próprios animais', async () => {
    expect(await root.all('select * from pets')).toEqual([]);
    const user = (await marina.c.get('/tutor/eu')).user.id;
    expect((await inClinic(A.id, (db) => db.all('select name from pets'), user)).map((p) => p.name)).toEqual(['Luna']);
    expect(await inClinic(A.id, (db) => db.all('select * from tasks'), user)).toEqual([]);
    await expect(inClinic(A.id, (db) => db.insert('pets', { clinic_id: B.id, tutor_id: outro.tutor, name: 'X', species: 'cao' }))).rejects.toThrow(/row-level/);
  });
  it('um tutor não acessa animal de outro tutor da mesma clínica', async () => {
    expect((await marina.c.req('GET', `/tutor/pets/${rui.pet}`)).status).toBe(404);
    expect((await marina.c.req('POST', `/tutor/pets/${rui.pet}/pesos`, { kg: 3, measured_on: '2026-01-01' })).status).toBe(404);
  });
});

describe('agenda', () => {
  const day = monday();
  it('agenda pelo app, aparece na clínica, e impede horário duplicado mesmo em corrida', async () => {
    const slots = await marina.c.get(`/tutor/pets/${marina.pet}/horarios?servico=${A.service}&dia=${day}`);
    expect(slots).toHaveLength(17);
    const s = slots[0];
    expect(new Date(s.starts_at).getTime()).toBe(new Date(at(day, '08:00')).getTime());
    const go = (t: typeof marina) => t.c.req('POST', `/tutor/pets/${t.pet}/agendar`, { service_id: A.service, vet_id: s.vet_id, starts_at: s.starts_at });
    const r = await Promise.all([go(marina), go(rui)]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    const list = (await A.c.get(`/clinica/agenda?de=${day}&ate=${day}`)).appointments;
    expect(list).toHaveLength(1);
    expect(list[0].origin).toBe('app');
  });
  it('recusa horário fora do expediente pelo app', async () => {
    expect((await marina.c.req('POST', `/tutor/pets/${marina.pet}/agendar`, { service_id: A.service, vet_id: A.vet, starts_at: at(day, '03:00') })).status).toBe(409);
  });
  it('encaixe convive com horário ocupado', async () => {
    const b = { pet_id: rui.pet, service_id: A.service, vet_id: A.vet, starts_at: at(day, '08:00') };
    expect((await A.c.req('POST', '/clinica/agenda', b)).status).toBe(409);
    expect((await A.c.req('POST', '/clinica/agenda', { ...b, squeeze_in: true })).status).toBe(201);
  });
  it('vaga cancelada vai para a fila, passa ao próximo na recusa ou no prazo, e é confirmada', async () => {
    const d = monday(2);
    const ze = await newTutor(A, 'Zé Lima', 'Fumaça');
    await ze.c.post(`/tutor/pets/${ze.pet}/agendar`, { service_id: A.service, vet_id: A.vet, starts_at: at(d, '09:00') });
    for (const t of [marina, rui]) await t.c.post('/tutor/lista-espera', { pet_id: t.pet, service_id: A.service, date_from: d, date_to: d, period: 'manha' });
    const a = (await ze.c.get('/tutor/agenda')).appointments[0];
    await ze.c.post(`/tutor/agenda/${a.id}/cancelar`);
    const o = (await marina.c.get('/tutor/inicio')).offers;
    expect(o).toHaveLength(1);
    expect((await rui.c.get('/tutor/inicio')).offers).toHaveLength(0);
    // reservada: ninguém mais a ocupa
    expect((await ze.c.get(`/tutor/pets/${ze.pet}/horarios?servico=${A.service}&dia=${d}`)).some((s: any) => +new Date(s.starts_at) === +new Date(at(d, '09:00')))).toBe(false);
    expect((await ze.c.req('POST', `/tutor/ofertas/${o[0].id}`, { accept: true })).status).toBe(404);
    await inClinic(A.id, (db) => db.run(`update slot_offers set expires_at = now() - interval '1 min' where status='aberta'`));
    expect((await marina.c.req('POST', `/tutor/ofertas/${o[0].id}`, { accept: true })).status).toBe(409);
    await tick();
    const o2 = (await rui.c.get('/tutor/inicio')).offers;
    expect(o2).toHaveLength(1);
    await rui.c.post(`/tutor/ofertas/${o2[0].id}`, { accept: true });
    const list = (await A.c.get(`/clinica/agenda?de=${d}&ate=${d}`)).appointments.filter((x: any) => x.status !== 'cancelado');
    expect(list.map((x: any) => [x.pet, x.status, x.origin])).toEqual([['Thor', 'confirmado', 'lista_espera']]);
    expect((await A.c.get('/clinica/lista-espera')).map((w: any) => w.pet)).toEqual(['Luna']);
  });
});

describe('cuidado', () => {
  it('consulta finalizada chega ao tutor sem notas internas e fica imutável', async () => {
    const { id } = await A.c.post('/clinica/prontuarios', { pet_id: marina.pet });
    expect((await marina.c.get(`/tutor/pets/${marina.pet}`)).records).toEqual([]);
    const f = { diagnosis: 'Otite externa', conduct: 'Limpeza e antibiótico', guidance: 'Evitar banho', internal_notes: 'SEGREDO', weight_kg: 12.4 };
    await A.c.post(`/clinica/prontuarios/${id}/finalizar`, { ...f, followups: [{ question: 'Como a Luna está?', scheduled_at: new Date(Date.now() - 1000).toISOString() }] });
    const d = await marina.c.get(`/tutor/pets/${marina.pet}`);
    expect(d.records[0].guidance).toBe('Evitar banho');
    expect(JSON.stringify(d)).not.toContain('SEGREDO');
    expect(JSON.stringify(await marina.c.get('/tutor/exportar'))).not.toContain('SEGREDO');
    expect(d.weights.at(-1).kg).toBe(12.4);
    expect((await A.c.req('PATCH', `/clinica/prontuarios/${id}`, { diagnosis: 'x' })).status).toBe(409);
    await expect(inClinic(A.id, (db) => db.run('update records set diagnosis=$1', ['x']))).rejects.toThrow(/finalizado/);
    await A.c.post(`/clinica/prontuarios/${id}/adendos`, { body: 'Cultura solicitada' });
    expect((await marina.c.get(`/tutor/pets/${marina.pet}`)).records[0].addenda[0].body).toBe('Cultura solicitada');
  });
  it('rascunho pode ser descartado, prontuário finalizado não', async () => {
    const { id } = await A.c.post('/clinica/prontuarios', { pet_id: rui.pet });
    await A.c.ok('DELETE', `/clinica/prontuarios/${id}`);
    const done = (await A.c.get(`/clinica/pacientes/${marina.pet}`)).records[0].id;
    expect((await A.c.req('DELETE', `/clinica/prontuarios/${done}`)).status).toBe(409);
  });
  it('acompanhamento pede contato e vira pendência urgente, uma só vez', async () => {
    await tick(); await tick();
    const f = (await marina.c.get('/tutor/inicio')).followups;
    expect(f).toHaveLength(1);
    expect((await marina.c.get('/tutor/avisos')).filter((n: any) => n.kind === 'acompanhamento')).toHaveLength(1);
    await marina.c.post(`/tutor/acompanhamentos/${f[0].id}`, { answer: 'contato', comment: 'Voltou a coçar' });
    expect((await marina.c.req('POST', `/tutor/acompanhamentos/${f[0].id}`, { answer: 'melhora' })).status).toBe(409);
    const t = (await A.c.get('/clinica/painel')).tasks[0];
    expect([t.kind, t.urgent, t.detail]).toEqual(['acompanhamento', true, 'Voltou a coçar']);
  });
  it('família compartilha cuidados sem dose duplicada e sem ver o financeiro', async () => {
    const link = await marina.c.post(`/tutor/pets/${marina.pet}/familia`);
    const bia = new Client();
    await bia.post(`/auth/convite/${link.url.split('/').at(-1)}`, { has_account: false, name: 'Bia Lopes', email: 'bia@teste.local', password: PW, terms: true });
    await A.c.post(`/clinica/pacientes/${marina.pet}/receitas`, { items: [{ medication: 'Cefalexina', dose: '1 comprimido', route: 'Oral', every_hours: 12, days: 7, starts_at: new Date().toISOString() }] });
    const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const c = await bia.get(`/tutor/cuidados?dia=${day}`);
    expect(c.treatments[0].total).toBe(14);
    const d = c.doses[0].id;
    const r = await Promise.all([bia.req('POST', `/tutor/doses/${d}/administrar`, {}), marina.c.req('POST', `/tutor/doses/${d}/administrar`, {})]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(r.find((x) => x.status === 409)!.body.error).toMatch(/(Bia|Marina) Lopes já registrou/);
    await A.c.post(`/clinica/pacientes/${marina.pet}/orcamentos`, { title: 'Limpeza dentária', valid_until: '2099-01-01', items: [{ description: 'Procedimento', qty: 1, unit_cents: 45000 }, { description: 'Gaze', qty: 2.5, unit_cents: 333 }] });
    expect(await bia.get('/tutor/financeiro')).toEqual({ quotes: [], charges: [] });
    const q = (await marina.c.get('/tutor/financeiro')).quotes[0];
    expect(q.total_cents).toBe(45833);
    expect((await bia.req('POST', `/tutor/orcamentos/${q.id}`, { approve: true })).status).toBe(404);
    await marina.c.post(`/tutor/orcamentos/${q.id}`, { approve: true });
    expect((await marina.c.req('POST', `/tutor/orcamentos/${q.id}`, { approve: true })).status).toBe(409);
    const ch = await A.c.get('/clinica/recebimentos');
    expect(ch).toHaveLength(1);
    await A.c.post(`/clinica/cobrancas/${ch[0].id}/receber`, { method: 'pix' });
    expect((await marina.c.get('/tutor/financeiro')).charges[0].paid_at).toBeTruthy();
    const user = (await bia.get('/tutor/eu')).user.id;
    await marina.c.ok('DELETE', `/tutor/pets/${marina.pet}/familia/${user}`);
    expect((await bia.req('GET', `/tutor/pets/${marina.pet}`)).status).toBe(404);
  });
  it('exame só aparece depois de liberado, com laudo protegido', async () => {
    const { id } = await A.c.post(`/clinica/pacientes/${marina.pet}/exames`, { name: 'Hemograma' });
    expect((await A.c.req('POST', `/clinica/exames/${id}/arquivo`, form(Buffer.from('<script>'), 'a.pdf'))).status).toBe(415);
    await A.c.ok('POST', `/clinica/exames/${id}/arquivo`, form(Buffer.from('%PDF-1.4 x'), 'laudo.pdf'));
    expect((await marina.c.get(`/tutor/pets/${marina.pet}`)).exams).toEqual([]);
    await A.c.post(`/clinica/exames/${id}/liberar`, { result: 'Normal' });
    const e = (await marina.c.get(`/tutor/pets/${marina.pet}`)).exams[0];
    expect((await marina.c.req('GET', `/tutor/pets/${marina.pet}/arquivos/${e.file_id}`)).res.headers.get('content-type')).toBe('application/pdf');
    expect((await rui.c.req('GET', `/tutor/pets/${rui.pet}/arquivos/${e.file_id}`)).status).toBe(404);
  });
  it('internação: leito único, boletim interno oculto, alta visível', async () => {
    const { id } = await A.c.post(`/clinica/pacientes/${marina.pet}/internacoes`, { bed: 'Canil 1', reason: 'Observação' });
    expect((await A.c.req('POST', `/clinica/pacientes/${rui.pet}/internacoes`, { bed: 'canil 1', reason: 'x' })).body.error).toBe('Este leito já está ocupado.');
    await A.c.post(`/clinica/internacoes/${id}/boletins`, { condition: 'estavel', body: 'Comeu bem' });
    await A.c.post(`/clinica/internacoes/${id}/boletins`, { condition: 'atencao', body: 'INTERNO', published: false });
    const s = (await marina.c.get('/tutor/inicio')).stays;
    expect(s[0].bulletins.map((b: any) => b.body)).toEqual(['Comeu bem']);
    await A.c.post(`/clinica/internacoes/${id}/alta`, { discharge_notes: 'Repouso' });
    expect((await marina.c.get(`/tutor/pets/${marina.pet}`)).stays[0].discharge_notes).toBe('Repouso');
  });
  it('passaporte público mostra só o essencial e pode ser desligado', async () => {
    await A.c.post(`/clinica/pacientes/${marina.pet}/vacinas`, { vaccine: 'V10', lot: 'L1', applied_on: '2026-06-01', next_due_on: '2027-06-01' });
    await marina.c.ok('POST', `/tutor/pets/${marina.pet}/foto`, form(PNG, 'f.png'));
    const p = await marina.c.ok('PUT', `/tutor/pets/${marina.pet}/passaporte`, { active: true, show_phone: false });
    const r = await new Client().get(`/publico/passaporte/${p.token}`);
    expect([r.pet.name, r.tutor.name, r.tutor.phone, r.vaccines[0].vaccine]).toEqual(['Luna', 'Marina', null, 'V10']);
    expect(JSON.stringify(r)).not.toMatch(/Otite|Lopes/);
    await marina.c.ok('PUT', `/tutor/pets/${marina.pet}/passaporte`, { active: false, show_phone: false });
    expect((await new Client().req('GET', `/publico/passaporte/${p.token}`)).status).toBe(404);
  });
});

describe('permissões da equipe', () => {
  it('recepção não lê prontuário nem prescreve, e o último admin não pode sair', async () => {
    const inv = await A.c.post('/clinica/equipe/convites', { name: 'Lia', email: 'lia@teste.local', role: 'recepcao', is_vet: false });
    const lia = new Client();
    await lia.post(`/auth/convite/${inv.url.split('/').at(-1)}`, { has_account: false, name: 'Lia', email: 'lia@teste.local', password: PW, terms: true });
    const p = await lia.get(`/clinica/pacientes/${marina.pet}`);
    expect([p.records, p.prescriptions, p.exams]).toEqual([[], [], []]);
    expect((await lia.req('POST', '/clinica/prontuarios', { pet_id: marina.pet })).status).toBe(403);
    expect((await lia.req('PATCH', '/clinica/clinica', { name: 'x' })).status).toBe(403);
    expect((await A.c.req('PATCH', `/clinica/equipe/${A.vet}`, { role: 'auxiliar', is_vet: false, active: true })).status).toBe(409);
    await A.c.ok('PATCH', `/clinica/equipe/${(await lia.get('/clinica/eu')).user.id}`, { role: 'recepcao', is_vet: false, active: false });
    expect((await lia.req('GET', '/clinica/painel')).status).toBe(401);
  });
});
