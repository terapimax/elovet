import { useDeferredValue, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Search } from 'lucide-react';
import { api, Badge, Button, Empty, Form, Load, Modal, PetAvatar, post, SPECIES, useApi, whatsapp } from '@elovet/ui';
import { InviteTutor, petBody, PetFields, TutorFields } from '../forms.tsx';
import { photo } from '../me.ts';

export function Patients() {
  const [text, setText] = useState(''); const q = useDeferredValue(text.trim()); const list = useApi<any[]>(`/clinica/tutores?q=${encodeURIComponent(q)}`);
  const [form, setForm] = useState<{ kind: 'tutor' | 'pet' | 'invite'; tutor?: any } | null>(null); const nav = useNavigate(); const close = () => setForm(null);
  return <>
    <header className="page-head"><h1>Pacientes e tutores</h1><Button onClick={() => setForm({ kind: 'tutor' })}>Cadastrar tutor</Button></header>
    <div className="search"><Search size={18} aria-hidden="true" /><input type="search" aria-label="Buscar" placeholder="Buscar por animal, tutor, telefone ou microchip" value={text} onChange={(e) => setText(e.target.value)} /></div>
    <Load q={list}>{(d) => !d.length ? (q ? <Empty title={`Nada encontrado para “${q}”`} /> : <Empty title="Cadastre o primeiro tutor" action={<Button onClick={() => setForm({ kind: 'tutor' })}>Cadastrar tutor</Button>}>Depois inclua os animais e envie o convite para o aplicativo.</Empty>) :
      <ul className="families sheet">{d.map((t) => <li key={t.id}>
        <div className="family-tutor"><strong>{t.name}</strong><span className="muted small">{t.phone ? <a href={whatsapp(t.phone, '')} target="_blank" rel="noreferrer">{t.phone}</a> : t.email ?? 'Sem contato'}</span><span className="row wrap">{t.connected ? <Badge tone="green">Usa o app</Badge> : <Button size="sm" tone="line" onClick={() => setForm({ kind: 'invite', tutor: t })}>Convidar para o app</Button>}<Button size="sm" tone="quiet" onClick={() => setForm({ kind: 'tutor', tutor: t })}>Editar</Button></span></div>
        <div className="family-pets">{t.pets.map((p: any) => <Link key={p.id} to={`/pacientes/${p.id}`}><PetAvatar species={p.species} src={photo(p.photo_file_id)} size={46} /><span><strong>{p.name}</strong><span className="muted small">{p.deceased_at ? 'Falecido(a)' : p.breed || SPECIES[p.species]}</span></span></Link>)}<button type="button" className="add-pet" onClick={() => setForm({ kind: 'pet', tutor: t })}>Incluir animal</button></div></li>)}</ul>}</Load>
    {form?.kind === 'tutor' && <TutorModal tutor={form.tutor} onClose={close} onCreated={(t) => setForm({ kind: 'pet', tutor: t })} />}
    {form?.kind === 'pet' && <Modal title={`Animal de ${form.tutor.name}`} onClose={close}><Form submit="Cadastrar animal" done="Animal cadastrado" onCancel={close} onSubmit={async (v) => { const r = await post('/clinica/pacientes', { ...petBody(v), tutor_id: form.tutor.id }); nav(`/pacientes/${r.id}`); }}><PetFields /></Form></Modal>}
    {form?.kind === 'invite' && <InviteTutor tutor={form.tutor} onClose={close} />}
  </>;
}
function TutorModal({ tutor, onClose, onCreated }: { tutor?: any; onClose: () => void; onCreated: (t: any) => void }) {
  const full = useApi(tutor ? `/clinica/tutores/${tutor.id}` : null, false);
  const body = (t?: any) => <Form submit={t ? 'Salvar' : 'Salvar e incluir animal'} done="Tutor salvo" onCancel={onClose} onSubmit={async (v) => { if (t) { await api('PATCH', `/clinica/tutores/${t.id}`, v); onClose(); } else { const r = await post('/clinica/tutores', v); onCreated({ id: r.id, name: v.name }); } }}><TutorFields t={t} /></Form>;
  return <Modal title={tutor ? 'Editar tutor' : 'Cadastrar tutor'} onClose={onClose}>{tutor ? <Load q={full}>{body}</Load> : body()}</Modal>;
}
