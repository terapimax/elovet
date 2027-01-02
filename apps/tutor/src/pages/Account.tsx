import { useState } from 'react';
import { Link } from 'react-router';
import { api, Button, Field, fileUrl, Form, Modal, post, signOut, useAct, whatsapp } from '@elovet/ui';
import { Install } from '../install.tsx';
import { useMe } from '../me.ts';

export function Account() {
  const me = useMe(); const [ask, setAsk] = useState<'' | 'prontuario' | 'exclusao'>(''); const { act, busy } = useAct(); const own = me.clinics.filter((c) => c.owner);
  return <><header className="head"><h1>Conta</h1></header><div className="stack">
    {own.length > 0 && <Link className="card plain row" to="/financeiro"><h2 className="grow">Orçamentos e pagamentos</h2><span className="btn line sm">Abrir</span></Link>}
    <Install />
    <section className="card"><h2>Seus dados</h2><Form submit="Salvar" done="Dados salvos" onSubmit={(v) => api('PATCH', '/tutor/conta', { name: v.name, phone: v.phone })}><Field label="Nome" name="name" defaultValue={me.user.name} autoComplete="name" /><Field label="Celular" name="phone" type="tel" defaultValue={me.user.phone ?? ''} autoComplete="tel" /><Field label="E-mail" name="email" value={me.user.email} readOnly wide /></Form></section>
    {me.clinics.map((c) => <section className="card" key={c.id}><h2>{c.name}</h2>{c.address && <p className="muted">{c.address}</p>}<div className="row wrap">{c.whatsapp && <a className="btn line sm" href={whatsapp(c.whatsapp, 'Olá!')} target="_blank" rel="noreferrer">WhatsApp</a>}{c.phone && <a className="btn line sm" href={`tel:${c.phone}`}>{c.phone}</a>}</div></section>)}
    <section className="card"><h2>Privacidade</h2><div className="links"><button type="button" className="link" disabled={busy} onClick={() => act(async () => { const u = await fileUrl('/tutor/exportar'); const a = document.createElement('a'); a.href = u; a.download = 'meus-dados.json'; a.click(); }, 'Download iniciado')}>Baixar meus dados</button>{own.length > 0 && <><button type="button" className="link" onClick={() => setAsk('prontuario')}>Pedir cópia do prontuário</button><button type="button" className="link" onClick={() => setAsk('exclusao')}>Pedir exclusão dos meus dados</button></>}<Link to="/termos">Termos e privacidade</Link></div></section>
    <Button tone="line" onClick={async () => { await signOut('tutor'); location.assign('/app/entrar'); }}>Sair da conta</Button></div>
    {ask && <Modal title={ask === 'prontuario' ? 'Pedir cópia do prontuário' : 'Pedir exclusão dos dados'} onClose={() => setAsk('')}><Form submit="Enviar pedido" done="Pedido enviado à clínica" onCancel={() => setAsk('')} onSubmit={async (v) => { await post('/tutor/solicitacoes', { kind: ask, clinic_id: v.clinic_id ?? own[0]!.id, password: v.password }); setAsk(''); }}><p>{ask === 'prontuario' ? 'A clínica tem até 5 dias úteis para entregar a cópia. Se precisar de mais tempo, deve justificar por escrito.' : 'A clínica avalia o pedido. Alguns registros clínicos podem precisar ser mantidos por obrigação legal.'}</p>{own.length > 1 && <Field as="select" label="Clínica" name="clinic_id" wide>{own.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Field>}<Field label="Confirme sua senha" name="password" type="password" autoComplete="current-password" wide /></Form></Modal>}</>;
}
