import { useState } from 'react';
import { Link } from 'react-router';
import { Badge, Button, Check, CONDITION, Empty, Field, Form, Load, Modal, PetAvatar, post, shortDateTime, statusTone, useApi } from '@elovet/ui';
import { photo, useMe } from '../me.ts';

export function Stays() {
  const q = useApi<any[]>('/clinica/internacoes');
  return <><header className="page-head"><h1>Internação</h1></header><Load q={q}>{(l) => { const on = l.filter((s) => !s.discharged_at), off = l.filter((s) => s.discharged_at); return <div className="stack">
    {!on.length ? <Empty title="Nenhum paciente internado">Para internar, abra a ficha do paciente e use a seção Internação.</Empty> : <div className="stays">{on.map((s) => <Stay key={s.id} s={s} />)}</div>}
    {off.length > 0 && <section className="sheet block"><h2>Altas dos últimos 30 dias</h2><ul className="rows">{off.map((s) => <li key={s.id}><div className="grow"><strong><Link to={`/pacientes/${s.pet_id}?ver=internacao`}>{s.pet}</Link></strong><p className="muted small">{s.reason}</p></div><span className="small">{shortDateTime(s.discharged_at)}</span></li>)}</ul></section>}</div>; }}</Load></>;
}
export function Stay({ s, compact }: { s: any; compact?: boolean }) {
  const me = useMe(); const [form, setForm] = useState<'' | 'boletim' | 'alta'>(''); const close = () => setForm('');
  return <article className="sheet block"><header>{compact ? <div><h2>{s.bed}</h2><p className="muted small">{s.reason}</p></div> : <div className="row"><PetAvatar species={s.species} src={photo(s.photo_file_id)} size={48} /><div><h2><Link to={`/pacientes/${s.pet_id}?ver=internacao`}>{s.pet}</Link></h2><p className="muted small">{s.bed}. {s.reason}</p></div></div>}{s.discharged_at ? <Badge>Alta em {shortDateTime(s.discharged_at)}</Badge> : s.bulletins[0] && <Badge tone={statusTone(s.bulletins[0].condition)}>{CONDITION[s.bulletins[0].condition]}</Badge>}</header>
    <p className="small muted">Admissão em {shortDateTime(s.admitted_at)}</p>{s.discharge_notes && <p className="pre"><strong>Alta:</strong> {s.discharge_notes}</p>}
    {!s.discharged_at && <div className="row wrap"><Button size="sm" onClick={() => setForm('boletim')}>Novo boletim</Button>{me.can.vet && <Button size="sm" tone="line" onClick={() => setForm('alta')}>Dar alta</Button>}</div>}
    <ol className="bulletins">{s.bulletins.map((b: any) => <li key={b.id} className={b.condition}><p className="small muted">{shortDateTime(b.created_at)}, {b.author}. {CONDITION[b.condition]}{!b.published && '. Interno, não enviado ao tutor'}</p><p className="pre">{b.body}</p></li>)}</ol>
    {form === 'boletim' && <Modal title={`Boletim de ${s.pet}`} onClose={close}><Form submit="Registrar boletim" done="Boletim registrado" onCancel={close} onSubmit={async (v) => { await post(`/clinica/internacoes/${s.id}/boletins`, { condition: v.condition, body: v.body, published: v.published === 'on' }); close(); }}><Field as="select" label="Condição" name="condition" defaultValue={s.bulletins[0]?.condition ?? 'estavel'} wide>{Object.entries(CONDITION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Field><Field as="textarea" label="Evolução" name="body" rows={5} wide autoFocus /><Check name="published" label="Enviar ao tutor" hint="Desmarque para um registro interno." defaultChecked /></Form></Modal>}
    {form === 'alta' && <Modal title={`Alta de ${s.pet}`} onClose={close}><Form submit="Registrar alta" done="Alta registrada" onCancel={close} onSubmit={async (v) => { await post(`/clinica/internacoes/${s.id}/alta`, v); close(); }}><Field as="textarea" label="Orientações para casa" name="discharge_notes" rows={5} wide hint="Visível ao tutor no aplicativo." autoFocus /></Form></Modal>}</article>;
}
