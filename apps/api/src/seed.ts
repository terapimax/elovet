// Dados de demonstração, criados pela própria API. Só roda em banco vazio.
import { app } from './app.ts';
import { inClinic, pool, root } from './db.ts';
import { tick } from './jobs.ts';

const PW = process.env.DEMO_PASSWORD ?? 'demonstracao-2027';
if (await root.one('select 1 from clinics')) { console.log('O banco já tem clínicas. Nada foi alterado.'); await pool.end(); process.exit(0); }
function client() {
  let cookie = '';
  return async (method: string, path: string, body?: unknown): Promise<any> => {
    const r = await app.request(`/api${path}`, { method, headers: { 'x-elovet': 'web', 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]!;
    const j = await r.json(); if (!r.ok) throw new Error(`${method} ${path}: ${JSON.stringify(j)}`); return j;
  };
}
const day = (n: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + n * 864e5));
const at = (n: number, h: string) => `${day(n)}T${h}:00-03:00`;
const token = (url: string) => url.split('/').at(-1);

const helena = client();
await helena('POST', '/auth/registrar-clinica', { clinic_name: 'Clínica Jacarandá', name: 'Helena Duarte', email: 'helena@demo.elovet', password: PW, is_vet: true, crmv: 'SP 21480', terms: true });
await helena('PATCH', '/clinica/clinica', { phone: '(11) 3555-0142', whatsapp: '(11) 95555-0142', address: 'Rua das Acácias, 210, São Paulo' });
const me = await helena('GET', '/clinica/eu');
await helena('POST', '/clinica/servicos', { name: 'Dermatologia', minutes: 60, price_cents: 28000, online: true });
const svc = Object.fromEntries((await helena('GET', '/clinica/servicos')).map((s: any) => [s.name, s.id]));
const team = async (name: string, email: string, role: string, crmv?: string) => {
  const inv = await helena('POST', '/clinica/equipe/convites', { name, email, role, is_vet: !!crmv, crmv });
  const c = client(); await c('POST', `/auth/convite/${token(inv.url)}`, { has_account: false, name, email, password: PW, terms: true }); return { c, id: (await c('GET', '/clinica/eu')).user.id };
};
const tomas = await team('Tomás Arruda', 'tomas@demo.elovet', 'veterinario', 'SP 30917');
await team('Lívia Nunes', 'livia@demo.elovet', 'recepcao');

const people: [string, string, string, any[]][] = [
  ['Marina Lopes', 'marina@demo.elovet', '(11) 95555-0110', [{ name: 'Luna', species: 'cao', breed: 'Golden Retriever', sex: 'femea', neutered: true, birth_date: '2021-04-12', color: 'Dourada', microchip: '963008000123456', allergies: 'Alergia a dipirona' }, { name: 'Simba', species: 'gato', breed: 'Sem raça definida', sex: 'macho', neutered: true, birth_date: '2023-08-02' }]],
  ['Rui Prado', 'rui@demo.elovet', '(11) 95555-0121', [{ name: 'Thor', species: 'cao', breed: 'Bulldog Francês', sex: 'macho', birth_date: '2020-01-20' }]],
  ['Camila Sato', '', '(11) 95555-0133', [{ name: 'Nina', species: 'gato', breed: 'Siamês', sex: 'femea', neutered: true, birth_date: '2019-11-05' }]],
  ['Jorge Almeida', '', '(11) 95555-0147', [{ name: 'Bento', species: 'cao', breed: 'Beagle', sex: 'macho', birth_date: '2022-06-30' }, { name: 'Kiwi', species: 'ave', breed: 'Calopsita' }]],
  ['Priscila Moraes', '', '(11) 95555-0158', [{ name: 'Pipoca', species: 'roedor', breed: 'Porquinho-da-índia', sex: 'femea', birth_date: '2024-09-10' }]],
];
const pet: Record<string, string> = {}; const app_: Record<string, ReturnType<typeof client>> = {};
for (const [name, email, phone, pets] of people) {
  const t = await helena('POST', '/clinica/tutores', { name, email, phone });
  for (const p of pets) pet[p.name] = (await helena('POST', '/clinica/pacientes', { ...p, tutor_id: t.id })).id;
  if (email) { const inv = await helena('POST', `/clinica/tutores/${t.id}/convite`); const c = client(); await c('POST', `/auth/convite/${token(inv.url)}`, { has_account: false, name, phone, email, password: PW, terms: true }); app_[name] = c; }
}
const marina = app_['Marina Lopes']!;
const fam = await marina('POST', `/tutor/pets/${pet.Luna}/familia`);
await client()('POST', `/auth/convite/${token(fam.url)}`, { has_account: false, name: 'Pedro Lopes', email: 'pedro@demo.elovet', password: PW, terms: true });

for (const [n, kg] of [[-420, 24.1], [-330, 25.6], [-240, 26.8], [-150, 27.9], [-60, 28.7]] as const) await helena('POST', `/clinica/pacientes/${pet.Luna}/pesos`, { kg, measured_on: day(n) });
for (const v of [{ vaccine: 'V10', manufacturer: 'Zoetis', lot: 'A7731', applied_on: day(-200), next_due_on: day(165) }, { vaccine: 'Antirrábica', manufacturer: 'MSD', lot: 'R2209', applied_on: day(-355), next_due_on: day(10) }]) await helena('POST', `/clinica/pacientes/${pet.Luna}/vacinas`, v);
await helena('POST', `/clinica/pacientes/${pet.Simba}/vacinas`, { vaccine: 'V4', lot: 'F1180', applied_on: day(-380), next_due_on: day(-15) });

const vets = [me.user.id, tomas.id];
const today: [string, string, number, string, string?][] = [['08:30', 'Nina', 0, 'Retorno'], ['09:30', 'Bento', 0, 'Consulta', 'Vômito desde ontem'], ['10:00', 'Thor', 1, 'Dermatologia', 'Coceira nas patas'], ['11:30', 'Pipoca', 0, 'Consulta'], ['14:00', 'Simba', 1, 'Vacinação'], ['15:30', 'Kiwi', 0, 'Consulta', 'Perda de penas'], ['16:30', 'Bento', 1, 'Retorno']];
const ids: Record<string, string> = {};
for (const [h, p, v, s, reason] of today) ids[`${p}${h}`] = (await helena('POST', '/clinica/agenda', { pet_id: pet[p], service_id: svc[s], vet_id: vets[v], starts_at: at(0, h), reason, squeeze_in: false })).id;
await helena('POST', `/clinica/agenda/${ids['Nina08:30']}/status`, { status: 'confirmado' });
await helena('POST', '/clinica/agenda', { pet_id: pet.Luna, service_id: svc.Retorno, vet_id: vets[0], starts_at: at(3, '10:00'), squeeze_in: true });

const rec = await helena('POST', '/clinica/prontuarios', { pet_id: pet.Luna });
await helena('POST', `/clinica/prontuarios/${rec.id}/finalizar`, { complaint: 'Coceira intensa no ouvido direito há 4 dias.', anamnesis: 'Tutora relata que Luna balança a cabeça com frequência. Banho há uma semana, sem proteção nas orelhas.', exam: 'Conduto direito com eritema e secreção acastanhada. Membrana timpânica íntegra.', diagnosis: 'Otite externa no ouvido direito', conduct: 'Limpeza do conduto em consulta. Antibiótico oral e solução otológica. Retorno em 7 dias.', guidance: 'Não deixe entrar água nos ouvidos até o retorno.\nAplique a solução com Luna deitada e massageie a base da orelha por 30 segundos.', internal_notes: 'Considerar citologia se não houver resposta.', weight_kg: 29.2, temperature_c: 38.9, heart_rate: 96, resp_rate: 24,
  followups: [{ question: 'Como a Luna está se sentindo hoje?', scheduled_at: new Date(Date.now() - 60000).toISOString() }, { question: 'O ouvido da Luna ainda incomoda?', scheduled_at: at(4, '10:00') }] });
await helena('POST', `/clinica/pacientes/${pet.Luna}/receitas`, { record_id: rec.id, items: [
  { medication: 'Cefalexina 600 mg', dose: '1 comprimido', route: 'Oral', every_hours: 12, days: 7, starts_at: at(-1, '08:00'), instructions: 'Dar junto com a comida.' }, { medication: 'Solução otológica', dose: '5 gotas no ouvido direito', route: 'Otológica', every_hours: 24, days: 7, starts_at: at(-1, '20:00') }] });
const doses = (await marina('GET', `/tutor/cuidados?dia=${day(-1)}`)).doses;
for (const d of doses) await marina('POST', `/tutor/doses/${d.id}/administrar`, {});
const ex = await helena('POST', `/clinica/pacientes/${pet.Luna}/exames`, { name: 'Hemograma completo', record_id: rec.id });
await helena('POST', `/clinica/exames/${ex.id}/liberar`, { result: 'Valores dentro da referência para a espécie. Sem sinais de infecção sistêmica.' });
await helena('POST', `/clinica/pacientes/${pet.Luna}/orcamentos`, { title: 'Limpeza dentária', valid_until: day(20), notes: 'Inclui avaliação pré-anestésica.', items: [{ description: 'Profilaxia dentária', qty: 1, unit_cents: 48000 }, { description: 'Anestesia inalatória', qty: 1, unit_cents: 35000 }, { description: 'Exames pré-anestésicos', qty: 2, unit_cents: 6500 }] });
const ch = await helena('POST', `/clinica/pacientes/${pet.Luna}/cobrancas`, { description: 'Consulta', amount_cents: 18000, due_on: day(0) });
await helena('POST', `/clinica/cobrancas/${ch.id}/receber`, { method: 'pix' });
await helena('POST', `/clinica/pacientes/${pet.Nina}/cobrancas`, { description: 'Exames de sangue', amount_cents: 21500, due_on: day(-9) });
const stay = await helena('POST', `/clinica/pacientes/${pet.Thor}/internacoes`, { bed: 'Canil 2', reason: 'Observação após gastroenterite' });
await helena('POST', `/clinica/internacoes/${stay.id}/boletins`, { condition: 'melhorando', body: 'Thor passou bem a noite, sem novos episódios de vômito. Aceitou 50 g de ração úmida pela manhã.' });
await app_['Rui Prado']!('POST', '/tutor/lista-espera', { pet_id: pet.Thor, service_id: svc.Consulta, date_from: day(0), date_to: day(14), period: 'qualquer' });
await tick();
await inClinic(me.clinic.id, (db) => db.run(`update tasks set done_at=now() where kind='cadastro'`));
console.log(`\nDemonstração pronta. Senha de todas as contas: ${process.env.VERCEL ? 'a definida em DEMO_PASSWORD' : PW}
  Painel:     helena@demo.elovet (administradora e veterinária), tomas@demo.elovet (veterinário), livia@demo.elovet (recepção)
  Aplicativo: marina@demo.elovet (tutora), pedro@demo.elovet (familiar), rui@demo.elovet (tutor com internação)`);
await pool.end();
