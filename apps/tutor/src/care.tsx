import { useState } from 'react';
import { Check as Tick } from 'lucide-react';
import { Button, Confirm, dayLabel, Field, Form, isoDay, post, time, useAct, relDay, minutesOf } from '@elovet/ui';
import { useMe } from './me.ts';

/** Uma dose. Confirma antes de registrar fora do horário, para evitar engano. */
export function Dose({ d, showPet }: { d: any; showPet?: boolean }) {
  const me = useMe(); const { act, busy } = useAct(); const [ask, setAsk] = useState(false);
  const due = +new Date(d.due_at); const late = !d.given_at && due < Date.now() - 30 * 60000; const early = due > Date.now() + 90 * 60000;
  const give = () => act(() => post(`/tutor/doses/${d.id}/administrar`), 'Dose registrada');
  const undo = d.given_by === me.user.id && +new Date(d.given_at) > Date.now() - 10 * 60000;
  return <li className={`dose ${d.given_at ? 'given' : late ? 'is-late' : ''}`}>
    <time>{time(d.due_at)}</time><div className="grow"><strong>{d.medication}</strong><span className="small muted">{d.dose}, {d.route.toLowerCase()}{showPet && `, ${d.pet}`}</span>{d.instructions && !d.given_at && <span className="small">{d.instructions}</span>}
      {d.given_at ? <span className="small by">{d.given_by === me.user.id ? 'Você deu' : `${d.given_by_name ?? 'Alguém'} deu`} às {time(d.given_at)}{undo && <> <button type="button" className="link" disabled={busy} onClick={() => act(() => post(`/tutor/doses/${d.id}/desfazer`), 'Registro desfeito')}>Desfazer</button></>}</span> : late && <span className="small amber">{isoDay(d.due_at) === isoDay() ? 'Atrasada' : `Prevista para ${dayLabel(isoDay(d.due_at)).toLowerCase()}`}</span>}</div>
    {d.given_at ? <span className="tick" aria-label="Administrada"><Tick size={18} /></span> : <Button size="sm" disabled={busy || due > Date.now() + 6 * 3600e3} onClick={() => (early ? setAsk(true) : give())}>Dei agora</Button>}
    {ask && <Confirm title="Registrar antes do horário?" action="Registrar agora" onClose={() => setAsk(false)} onConfirm={give}><p>Esta dose de {d.medication} está prevista para {relDay(d.due_at).toLowerCase()}. Confirme se {d.pet} já recebeu.</p></Confirm>}</li>;
}
export function FollowUp({ f }: { f: any }) {
  const [a, setA] = useState(''); const me = useMe();
  return <section className="card follow"><h2>Olá, {me.user.name.split(' ')[0]}! {f.question}</h2><Form key={a ? 'on' : 'off'} className={a ? '' : 'no-send'} submit={a === 'contato' ? 'Pedir contato' : 'Enviar resposta'} done={a === 'contato' ? 'Pedido enviado. A equipe verá com prioridade.' : 'Resposta enviada à clínica'} onSubmit={(v) => post(`/tutor/acompanhamentos/${f.id}`, { answer: a, comment: v.comment })}>
    <div className="answers">{([['melhora', 'Apresentou melhora'], ['igual', 'Continua igual'], ['contato', 'Gostaria de falar com a equipe']] as const).map(([k, l]) => <button key={k} type="button" className={k} aria-pressed={a === k} onClick={() => setA(k)}><i aria-hidden="true" />{l}</button>)}</div>
    {a && <Field as="textarea" label={a === 'contato' ? 'O que está acontecendo?' : 'Quer contar algo mais?'} name="comment" rows={2} wide hint={a === 'contato' ? 'Em uma emergência, ligue para a clínica ou vá direto ao atendimento.' : 'Opcional'} />}</Form></section>;
}
export function Offer({ o }: { o: any }) {
  const { act, busy } = useAct();
  return <section className="card offer"><h2>Surgiu uma vaga para {o.pet}</h2><p>{relDay(o.starts_at)}, {o.service} com {o.vet}</p><p className="small">Responda até {time(o.expires_at)}. Depois disso, a vaga vai para o próximo da lista.</p><div className="row"><Button disabled={busy} onClick={() => act(() => post(`/tutor/ofertas/${o.id}`, { accept: true }), 'Horário garantido')}>Quero a vaga</Button><Button tone="quiet" disabled={busy} onClick={() => act(() => post(`/tutor/ofertas/${o.id}`, { accept: false }), 'Tudo bem. Você continua na lista.')}>Agora não</Button></div></section>;
}
export { minutesOf };
