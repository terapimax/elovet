import { useDeferredValue, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { addDays, Badge, Button, Check, Copy, Empty, Field, Form, instant, isoDay, minutesOf, Modal, PERIOD, PetAvatar, post, relDay, SPECIES, STATUS, statusTone, time, toast, useAct, useApi, whatsapp, type Values } from '@elovet/ui';
import { photo, useMe } from './me.ts';

type Pet = { id: string; name: string; species: string; tutor: string; photo_file_id?: string | null };
/** Busca por animal, tutor, telefone ou microchip. */
export function PetPicker({ value, onPick }: { value: Pet | null; onPick: (p: Pet | null) => void }) {
  const [text, setText] = useState(''); const q = useDeferredValue(text.trim());
  const r = useApi<any[]>(!value && q.length >= 2 ? `/clinica/tutores?q=${encodeURIComponent(q)}` : null, false);
  if (value) return <div className="picked"><PetAvatar species={value.species} src={photo(value.photo_file_id)} size={38} /><span className="grow"><strong>{value.name}</strong><span className="muted small">{value.tutor}</span></span><Button tone="quiet" size="sm" onClick={() => onPick(null)}>Trocar</Button></div>;
  const pets = (r.data ?? []).flatMap((t) => t.pets.filter((p: any) => !p.deceased_at).map((p: any) => ({ ...p, tutor: t.name })));
  return <div className="picker"><Field label="Paciente" name="pet_id" placeholder="Nome do animal, do tutor ou microchip" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" autoFocus />
    {q.length >= 2 && r.data && <ul>{pets.slice(0, 8).map((p) => <li key={p.id}><button type="button" onClick={() => onPick(p)}><PetAvatar species={p.species} src={photo(p.photo_file_id)} size={34} /><span><strong>{p.name}</strong> <span className="muted">{p.tutor}</span></span></button></li>)}{!pets.length && <li className="muted none">Nenhum paciente encontrado. <Link to="/pacientes">Cadastrar</Link></li>}</ul>}</div>;
}
const need = (pet: Pet | null) => { if (!pet) throw new Error('Escolha o paciente.'); return pet.id; };

export function useVets() { const q = useApi('/clinica/equipe', false); return (q.data?.members ?? []).filter((m: any) => m.active && m.is_vet) as any[]; }

export function NewAppointment({ day, hour, vet, pet: initial, onClose, move }: { day: string; hour?: string; vet?: string; pet?: Pet; onClose: () => void; move?: any }) {
  const services = useApi<any[]>('/clinica/servicos', false).data ?? []; const vets = useVets();
  const [pet, setPet] = useState<Pet | null>(initial ?? null); const [d, setD] = useState(day); const [service, setService] = useState(move?.service_id ?? ''); const [v, setV] = useState(vet ?? move?.vet_id ?? '');
  const [hm, setHm] = useState(hour ?? ''); const [squeeze, setSqueeze] = useState(false);
  useEffect(() => { if (!service && services[0]) setService((services.find((s) => s.name === 'Consulta') ?? services[0]).id); }, [services.length]);
  useEffect(() => { if (!v && vets[0]) setV(vets[0].user_id); }, [vets.length]);
  const slots = useApi<any[]>(service && v && d ? `/clinica/horarios?servico=${service}&dia=${d}&vet=${v}` : null);
  const send = async () => {
    if (!hm) throw new Error('Escolha um horário.');
    const starts_at = instant(d, hm);
    if (move) await post(`/clinica/agenda/${move.id}/remarcar`, { starts_at, vet_id: v });
    else await post('/clinica/agenda', { pet_id: need(pet), service_id: service, vet_id: v, starts_at, squeeze_in: squeeze, reason: (document.querySelector<HTMLInputElement>('[name=reason]')?.value) });
    onClose();
  };
  return <Modal title={move ? `Remarcar ${move.pet}` : 'Agendar atendimento'} onClose={onClose}>
    <Form submit={move ? 'Remarcar' : 'Agendar'} done={move ? 'Atendimento remarcado' : 'Atendimento agendado'} onCancel={onClose} onSubmit={send}>
      {!move && <PetPicker value={pet} onPick={setPet} />}
      {!move && <Field as="select" label="Serviço" name="service_id" value={service} onChange={(e) => setService(e.target.value)}>{services.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.minutes} min)</option>)}</Field>}
      <Field as="select" label="Veterinário(a)" name="vet_id" value={v} onChange={(e) => setV(e.target.value)}>{vets.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}</Field>
      <Field label="Dia" name="day" type="date" value={d} onChange={(e) => { setD(e.target.value); setHm(''); }} />
      <Field label="Horário" name="starts_at" type="time" step={300} value={hm} onChange={(e) => setHm(e.target.value)} />
      <div><p className="small muted">Horários livres</p>{slots.data?.length ? <div className="slots">{slots.data.map((s) => <button type="button" key={s.starts_at} aria-pressed={time(s.starts_at) === hm} onClick={() => setHm(time(s.starts_at))}>{time(s.starts_at)}</button>)}</div> : <p className="small">{slots.isFetching && !slots.data ? 'Consultando…' : 'Sem horários livres neste dia. Escolha outro dia ou use um encaixe.'}</p>}</div>
      {!move && <><Field label="Motivo" name="reason" wide placeholder="Opcional" /><Check name="squeeze_in" label="Encaixe" hint="Permite marcar sobre um horário já ocupado." checked={squeeze} onChange={(e) => setSqueeze(e.target.checked)} /></>}
    </Form></Modal>;
}

const STEP: Record<string, [string, string] | undefined> = { agendado: ['confirmado', 'Confirmar'], confirmado: ['em_espera', 'Registrar chegada'], em_espera: undefined };
export function AppointmentModal({ a, onClose, onRecord }: { a: any; onClose: () => void; onRecord: (pet: string, rid: string) => void }) {
  const me = useMe(); const { act, busy } = useAct(); const [mode, setMode] = useState<'' | 'move' | 'cancel'>('');
  if (mode === 'move') return <NewAppointment day={isoDay(a.starts_at)} move={a} onClose={onClose} />;
  const set = (status: string, msg: string) => act(() => post(`/clinica/agenda/${a.id}/status`, { status }), msg).then((ok) => ok && onClose());
  const step = STEP[a.status]; const open = ['agendado', 'confirmado'].includes(a.status);
  if (mode === 'cancel') return <Modal title={`Cancelar atendimento de ${a.pet}?`} onClose={onClose}><Form submit="Cancelar atendimento" onCancel={() => setMode('')} onSubmit={async (v) => { const r: any = await post(`/clinica/agenda/${a.id}/status`, { status: 'cancelado', reason: v.reason }); toast(r.offered ? 'Cancelado. A vaga foi oferecida à lista de espera.' : 'Atendimento cancelado'); onClose(); }}>
    <p>O tutor será avisado pelo aplicativo. Se houver interessados na lista de espera, a vaga será oferecida a eles.</p><Field label="Motivo" name="reason" wide placeholder="Opcional, visível ao tutor" /></Form></Modal>;
  return <Modal title={a.pet} onClose={onClose}><div className="stack">
    <div className="row wrap"><Badge tone={statusTone(a.status)}>{STATUS[a.status]}</Badge>{a.squeeze_in && <Badge>Encaixe</Badge>}{a.origin !== 'clinica' && <Badge>{a.origin === 'app' ? 'Agendado pelo app' : 'Veio da lista de espera'}</Badge>}</div>
    <dl className="facts"><div><dt>Quando</dt><dd>{relDay(a.starts_at)} até {time(a.ends_at)}</dd></div><div><dt>Serviço</dt><dd>{a.service}</dd></div><div><dt>Profissional</dt><dd>{a.vet}</dd></div><div><dt>Tutor</dt><dd>{a.tutor}{a.tutor_phone && <> <a href={whatsapp(a.tutor_phone, `Olá, ${a.tutor.split(' ')[0]}! Aqui é da ${me.clinic.name}. Podemos confirmar o atendimento de ${a.pet}: ${relDay(a.starts_at)}?`)} target="_blank" rel="noreferrer">WhatsApp</a></>}</dd></div>{a.reason && <div><dt>Motivo</dt><dd>{a.reason}</dd></div>}{a.cancel_reason && <div><dt>Cancelamento</dt><dd>{a.cancel_reason}</dd></div>}</dl>
    <div className="row wrap">
      {step && <Button disabled={busy} onClick={() => set(step[0], 'Situação atualizada')}>{step[1]}</Button>}
      {a.status === 'agendado' && <Button tone="line" disabled={busy} onClick={() => set('em_espera', 'Chegada registrada')}>Registrar chegada</Button>}
      {me.can.vet && a.record_status !== 'finalizado' && !['cancelado', 'faltou'].includes(a.status) && <Button tone={step ? 'line' : 'solid'} disabled={busy} onClick={() => act(async () => { const r = await post('/clinica/prontuarios', { pet_id: a.pet_id, appointment_id: a.id }); onRecord(a.pet_id, r.id); })}>{a.record_id ? 'Continuar atendimento' : 'Iniciar atendimento'}</Button>}
      {['em_espera', 'em_atendimento'].includes(a.status) && !a.record_id && <Button tone="line" disabled={busy} onClick={() => set('concluido', 'Atendimento concluído')}>Concluir sem prontuário</Button>}
      <Link className="btn line" to={`/pacientes/${a.pet_id}`}>Abrir ficha</Link>
    </div>
    {open && <div className="row wrap foot"><Button tone="quiet" size="sm" onClick={() => setMode('move')}>Remarcar</Button><Button tone="quiet" size="sm" onClick={() => setMode('cancel')}>Cancelar</Button>{+new Date(a.starts_at) < Date.now() && <Button tone="quiet" size="sm" onClick={() => set('faltou', 'Falta registrada')}>Não compareceu</Button>}</div>}
  </div></Modal>;
}

export function NewWait({ onClose }: { onClose: () => void }) {
  const services = useApi<any[]>('/clinica/servicos', false).data ?? []; const vets = useVets(); const [pet, setPet] = useState<Pet | null>(null); const today = isoDay();
  return <Modal title="Incluir na lista de espera" onClose={onClose}><Form submit="Incluir" done="Incluído na lista de espera" onCancel={onClose} onSubmit={async (v) => { await post('/clinica/lista-espera', { ...v, pet_id: need(pet), vet_id: v.vet_id || null }); onClose(); }}>
    <PetPicker value={pet} onPick={setPet} />
    <Field as="select" label="Serviço" name="service_id">{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Field><Field as="select" label="Veterinário(a)" name="vet_id"><option value="">Qualquer</option>{vets.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}</Field>
    <Field label="A partir de" name="date_from" type="date" defaultValue={today} /><Field label="Até" name="date_to" type="date" defaultValue={addDays(today, 14)} />
    <Field as="select" label="Período" name="period" defaultValue="qualquer">{Object.entries(PERIOD).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Field></Form></Modal>;
}

export const TutorFields = ({ t = {} as any }) => <><Field label="Nome completo" name="name" defaultValue={t.name} wide autoFocus /><Field label="Telefone" name="phone" type="tel" defaultValue={t.phone ?? ''} /><Field label="E-mail" name="email" type="email" defaultValue={t.email ?? ''} /><Field label="CPF" name="cpf" defaultValue={t.cpf ?? ''} inputMode="numeric" /><Field label="Endereço" name="address" defaultValue={t.address ?? ''} /><Field as="textarea" label="Observações internas" name="notes" defaultValue={t.notes ?? ''} wide rows={2} /></>;
export const PetFields = ({ p = {} as any, prefix }: { p?: any; prefix?: ReactNode }) => <>{prefix}<Field label="Nome do animal" name="name" defaultValue={p.name} /><Field as="select" label="Espécie" name="species" defaultValue={p.species ?? 'cao'}>{Object.entries(SPECIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Field>
  <Field label="Raça" name="breed" defaultValue={p.breed ?? ''} /><Field as="select" label="Sexo" name="sex" defaultValue={p.sex ?? ''}><option value="">Não informado</option><option value="macho">Macho</option><option value="femea">Fêmea</option></Field>
  <Field label="Nascimento" name="birth_date" type="date" defaultValue={p.birth_date ?? ''} /><Field as="select" label="Castrado(a)" name="neutered" defaultValue={p.neutered == null ? '' : p.neutered ? 's' : 'n'}><option value="">Não informado</option><option value="s">Sim</option><option value="n">Não</option></Field>
  <Field label="Cor e pelagem" name="color" defaultValue={p.color ?? ''} /><Field label="Microchip" name="microchip" defaultValue={p.microchip ?? ''} /><Field label="Alergias e alertas" name="allergies" defaultValue={p.allergies ?? ''} wide /></>;
export const petBody = (v: Values) => ({ ...v, sex: v.sex || null, neutered: v.neutered === 's' ? true : v.neutered === 'n' ? false : null });

export function InviteTutor({ tutor, onClose }: { tutor: { id: string; name: string }; onClose: () => void }) {
  const me = useMe(); const [r, set] = useState<any>(null); const { act } = useAct();
  useEffect(() => { let on = true; act(async () => { const x = await post(`/clinica/tutores/${tutor.id}/convite`); if (on) set(x); }); return () => { on = false; }; }, []);
  return <Modal title="Convidar para o aplicativo" onClose={onClose}>{!r ? <Empty title="Criando o convite…" /> : <div className="stack"><p>Envie este link para {r.name}. Ele vale por 7 dias, funciona uma vez e substitui convites anteriores.</p><Copy value={r.url} /><div className="form-actions"><a className="btn solid" target="_blank" rel="noreferrer" href={whatsapp(r.phone, `Olá, ${r.name.split(' ')[0]}! A ${me.clinic.name} preparou seu acesso ao aplicativo com o histórico e os cuidados dos seus animais: ${r.url}`)}>Enviar pelo WhatsApp</a></div></div>}</Modal>;
}
export { minutesOf };
