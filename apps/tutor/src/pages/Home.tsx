import { Link } from 'react-router';
import { Badge, Button, CONDITION, Empty, isoDay, Load, money, PetAvatar, post, relDay, STATUS, statusTone, useAct, useApi, whatsapp } from '@elovet/ui';
import { Dose, FollowUp, Offer } from '../care.tsx';
import { Install } from '../install.tsx';
import { photo, useMe } from '../me.ts';

export function Home() {
  const me = useMe(); const q = useApi('/tutor/inicio'); const { act, busy } = useAct(); const pets = me.pets.filter((p) => !p.deceased_at); const clinic = me.clinics[0];
  if (!me.pets.length) return <Empty title={`Boas-vindas, ${me.user.name.split(' ')[0]}`} action={<Link className="btn solid" to="/pets?novo=1">Cadastrar animal</Link>}>Cadastre seu primeiro animal para agendar e acompanhar os cuidados.</Empty>;
  return <Load q={q}>{(d: any) => {
    const today = isoDay(); const now = Date.now(); const open = d.doses.filter((x: any) => !x.given_at && +new Date(x.due_at) < now + 14 * 3600e3); const next = open.slice(0, 3); const appt = d.appointments[0];
    const prog = (id: string) => { const l = d.doses.filter((x: any) => x.pet_id === id && isoDay(x.due_at) === today); return l.length ? l.filter((x: any) => x.given_at).length / l.length : undefined; };
    return <div className="stack home">
      <div className="pet-strip">{pets.map((p) => { const g = prog(p.id); return <Link key={p.id} to={`/pets/${p.id}`}><PetAvatar species={p.species} src={photo(p)} size={pets.length === 1 ? 96 : 76} progress={g} /><strong>{p.name}</strong><span className="small muted">{p.stay_id ? 'Internado(a)' : g === undefined ? 'Sem doses hoje' : g === 1 ? 'Doses em dia' : 'Doses pendentes'}</span></Link>; })}</div>
      {d.offers.map((o: any) => <Offer key={o.id} o={o} />)}{d.followups.map((f: any) => <FollowUp key={f.id} f={f} />)}
      {d.stays.map((s: any) => <Link key={s.id} className="card plain" to={`/pets/${s.pet_id}/internacao`}><div className="row"><h2 className="grow">{s.pet} está em internação</h2>{s.bulletins[0] && <Badge tone={statusTone(s.bulletins[0].condition)}>{CONDITION[s.bulletins[0].condition]}</Badge>}</div>{s.bulletins[0] ? <><p className="clamp">{s.bulletins[0].body}</p><p className="small muted">Boletim: {relDay(s.bulletins[0].created_at)}</p></> : <p className="muted">O primeiro boletim aparecerá aqui.</p>}</Link>)}
      {d.quotes.map((o: any) => <Link key={o.id} className="card plain row" to="/financeiro"><div className="grow"><h2>{o.title}</h2><p className="muted">Orçamento para {o.pet}, {money(o.total_cents)}</p></div><span className="btn line sm">Revisar</span></Link>)}
      <Install dismissible />
      {next.length > 0 && <section className="card"><div className="row"><h2 className="grow">Próximas doses</h2><Link to="/cuidados">Ver todas</Link></div><ul>{next.map((x: any) => <Dose key={x.id} d={x} showPet={pets.length > 1} />)}</ul></section>}
      {appt ? <section className="card"><h2>Próximo atendimento</h2><p className="when">{relDay(appt.starts_at)}</p><p className="muted">{appt.pet}, {appt.service} com {appt.vet}</p><div className="row wrap">{appt.status === 'agendado' ? <Button disabled={busy} onClick={() => act(() => post(`/tutor/agenda/${appt.id}/confirmar`), 'Presença confirmada')}>Confirmar presença</Button> : <Badge tone={statusTone(appt.status)}>{STATUS[appt.status]}</Badge>}<Link className="btn quiet" to="/agenda">Detalhes</Link></div></section>
        : <section className="card row"><div className="grow"><h2>Nenhum atendimento marcado</h2></div><Link className="btn solid" to="/agendar">Agendar</Link></section>}
      {clinic && (clinic.whatsapp || clinic.phone) && <p className="contact small">Precisa de ajuda? {clinic.whatsapp ? <a href={whatsapp(clinic.whatsapp, 'Olá!')} target="_blank" rel="noreferrer">Chamar a {clinic.name} no WhatsApp</a> : <a href={`tel:${clinic.phone}`}>Ligar para a {clinic.name}</a>}</p>}
    </div>;
  }}</Load>;
}
