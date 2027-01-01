import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Badge, Button, Empty, Load, PetAvatar, STATUS, cap, isoDay, money, post, shortDateTime, statusTone, time, useAct, useApi, weekday, whatsapp } from '@elovet/ui';
import { photo, useMe } from '../me.ts';
import { AppointmentModal, NewAppointment } from '../forms.tsx';

const KIND: Record<string, string> = { acompanhamento: 'Acompanhamento', agendamento: 'Agenda', orcamento: 'Orçamento', cadastro: 'Cadastro', privacidade: 'Privacidade', lista_espera: 'Lista de espera' };
export function Today() {
  const me = useMe(); const q = useApi('/clinica/painel'); const nav = useNavigate(); const { act, busy } = useAct();
  const [open, setOpen] = useState<any>(null); const [create, setCreate] = useState(false);
  return <>
    <header className="page-head"><div><h1>{weekday(new Date())}</h1></div><Button onClick={() => setCreate(true)}>Agendar</Button></header>
    <Load q={q}>{(d: any) => {
      const active = d.today.filter((a: any) => a.status !== 'faltou'); const done = active.filter((a: any) => a.status === 'concluido').length;
      const unconfirmed = d.today.filter((a: any) => a.status === 'agendado').length; const now = Date.now();
      const nextId = d.today.find((a: any) => ['agendado', 'confirmado', 'em_espera'].includes(a.status) && +new Date(a.ends_at) > now)?.id;
      return <>
        <dl className="figures">
          <div><dt>Atendimentos</dt><dd>{done}<small> de {active.length} concluídos</small></dd></div>
          <div><dt>A confirmar</dt><dd>{unconfirmed}</dd></div>
          {d.stays !== null && <div><dt>Internados</dt><dd><Link to="/internacao">{d.stays}</Link></dd></div>}
          {d.finance && <><div><dt>Recebido hoje</dt><dd>{money(d.finance.today_cents)}</dd></div><div><dt>Em atraso</dt><dd className={d.finance.overdue_cents ? 'late' : ''}>{money(d.finance.overdue_cents)}</dd></div></>}
        </dl>
        <div className="today">
          <section className="sheet"><h2 className="sheet-title">Atendimentos de hoje</h2>
            {!d.today.length ? <Empty title="Nenhum atendimento hoje" action={<Button tone="line" onClick={() => setCreate(true)}>Agendar</Button>} /> :
              <ol className="line">{d.today.map((a: any) => <li key={a.id} className={`${a.status} ${a.id === nextId ? 'next' : ''}`}>
                <button type="button" onClick={() => setOpen(a)}><time>{time(a.starts_at)}</time><i aria-hidden="true" /><PetAvatar species={a.species} src={photo(a.photo_file_id)} size={40} />
                  <span className="grow"><strong>{a.pet}</strong><span className="muted small">{a.service} com {a.vet}{a.squeeze_in ? ', encaixe' : ''}</span></span><Badge tone={statusTone(a.status)}>{STATUS[a.status]}</Badge></button></li>)}</ol>}
          </section>
          <section className="sheet"><h2 className="sheet-title">Pendências {d.tasks.length > 0 && <span className="muted">{d.tasks.length}</span>}</h2>
            {!d.tasks.length && !d.drafts.length ? <Empty title="Tudo em dia">Respostas dos tutores e pedidos feitos pelo app aparecem aqui.</Empty> :
              <ul className="tasks">
                {d.drafts.map((r: any) => <li key={r.id}><div className="grow"><span className="small muted">Prontuário em rascunho</span><strong>{r.pet}</strong><p>Aberto em {shortDateTime(r.created_at)}</p></div><Link className="btn line sm" to={`/pacientes/${r.pet_id}/prontuario/${r.id}`}>Continuar</Link></li>)}
                {d.tasks.map((t: any) => <li key={t.id} className={t.urgent ? 'urgent' : ''}><div className="grow"><span className="small muted">{KIND[t.kind]}, {shortDateTime(t.created_at)}</span><strong>{t.pet_id ? <Link to={`/pacientes/${t.pet_id}`}>{t.title}</Link> : t.title}</strong>{t.detail && <p className="pre">{t.detail}</p>}</div>
                  <Button tone="line" size="sm" disabled={busy} onClick={() => act(() => post(`/clinica/pendencias/${t.id}/concluir`), 'Pendência concluída')}>Concluir</Button></li>)}
              </ul>}
          </section>
        </div>
      </>;
    }}</Load>
    {open && <AppointmentModal a={open} onClose={() => setOpen(null)} onRecord={(pet, rid) => nav(`/pacientes/${pet}/prontuario/${rid}`)} />}
    {create && <NewAppointment day={isoDay()} onClose={() => setCreate(false)} />}
  </>;
}
