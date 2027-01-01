import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, api, Button, Confirm, dayLabel, Empty, isoDay, Load, minutesOf, PERIOD, plainDate, shortDateTime, STATUS, Tabs, time, useAct, useApi, whatsapp } from '@elovet/ui';
import { AppointmentModal, NewAppointment, NewWait, useVets } from '../forms.tsx';
import { useMe } from '../me.ts';

const PX = 1.5;
/** Blocos que se cruzam (encaixes) dividem a largura da coluna. */
function lanes(list: any[]) {
  const out: any[] = []; let group: any[] = []; let end = 0;
  const flush = () => { const n = Math.max(0, ...group.map((g) => g.lane + 1)); group.forEach((g) => out.push({ ...g, of: n })); group = []; };
  for (const a of [...list].sort((x, y) => +new Date(x.starts_at) - +new Date(y.starts_at))) {
    const s = +new Date(a.starts_at), e = +new Date(a.ends_at);
    if (s >= end) flush();
    let lane = 0; while (group.some((g) => g.lane === lane && +new Date(g.ends_at) > s)) lane++;
    group.push({ ...a, lane }); end = Math.max(end, e);
  }
  flush(); return out;
}
export function Agenda() {
  const me = useMe(); const nav = useNavigate(); const [sp, setSp] = useSearchParams(); const day = sp.get('dia') ?? isoDay(); const tab = sp.get('ver') ?? 'dia';
  const go = (d: string) => setSp({ dia: d }); const vets = useVets(); const wait = useApi<any[]>('/clinica/lista-espera');
  const q = useApi(tab === 'dia' ? `/clinica/agenda?de=${day}&ate=${day}` : null);
  const [open, setOpen] = useState<any>(null); const [create, setCreate] = useState<{ hour?: string; vet?: string } | null>(null); const [addWait, setAddWait] = useState(false);
  const wins = me.clinic.hours[String(new Date(`${day}T12:00:00Z`).getUTCDay())] ?? []; const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  return <>
    <header className="page-head"><h1>Agenda</h1><div className="row wrap">{tab === 'dia' ? <Button onClick={() => setCreate({})}>Agendar</Button> : <Button onClick={() => setAddWait(true)}>Incluir na lista</Button>}</div></header>
    <Tabs tabs={[['dia', 'Dia'], ['espera', 'Lista de espera', wait.data?.length]]} value={tab} onChange={(v) => setSp(v === 'dia' ? { dia: day } : { ver: v })} />
    {tab === 'espera' ? <Load q={wait}>{(list) => <Waiting list={list} />}</Load> : <>
      <div className="day-nav"><button type="button" className="icon-btn" aria-label="Dia anterior" onClick={() => go(addDays(day, -1))}><ChevronLeft /></button><h2>{dayLabel(day)}</h2><button type="button" className="icon-btn" aria-label="Próximo dia" onClick={() => go(addDays(day, 1))}><ChevronRight /></button><input type="date" aria-label="Ir para o dia" value={day} onChange={(e) => e.target.value && go(e.target.value)} />{day !== isoDay() && <Button tone="quiet" size="sm" onClick={() => go(isoDay())}>Hoje</Button>}</div>
      <Load q={q}>{(d: any) => {
        const live = d.appointments.filter((a: any) => a.status !== 'cancelado'); const gone = d.appointments.filter((a: any) => a.status === 'cancelado' && a.cancel_reason !== 'Remarcado');
        const cols = [...vets, ...[...new Map(live.filter((a: any) => !vets.some((v) => v.user_id === a.vet_id)).map((a: any) => [a.vet_id, { user_id: a.vet_id, name: a.vet }])).values()] as any[]];
        const from = Math.floor(Math.min(...wins.map((w) => mins(w[0])), ...live.map((a: any) => minutesOf(a.starts_at)), wins.length ? 1440 : 480) / 60) * 60; const to = Math.ceil(Math.max(...wins.map((w) => mins(w[1])), ...live.map((a: any) => minutesOf(a.ends_at)), wins.length ? 0 : 1080) / 60) * 60;
        const hours = Array.from({ length: (to - from) / 60 }, (_, i) => from + i * 60); const pos = (a: any) => ({ top: (minutesOf(a.starts_at) - from) * PX, height: Math.max(30, ((+new Date(a.ends_at) - +new Date(a.starts_at)) / 60000) * PX) - 2 }); const now = minutesOf(new Date());
        if (!cols.length) return <Empty title="Nenhum veterinário na equipe">Convide um profissional em Ajustes para abrir a agenda.</Empty>;
        return <>{!wins.length && <p className="note">A clínica não abre neste dia. Ainda é possível marcar um atendimento manualmente.</p>}
          <div className="cal sheet"><div className="cal-in" style={{ gridTemplateColumns: `56px repeat(${cols.length}, minmax(170px, 1fr))` }}>
            <div className="cal-head" />{cols.map((v) => <div key={v.user_id} className="cal-head">{v.name}</div>)}
            <div className="cal-hours" style={{ height: (to - from) * PX }}>{hours.map((h) => <span key={h} style={{ top: (h - from) * PX }}>{String(h / 60).padStart(2, '0')}:00</span>)}</div>
            {cols.map((v) => <div key={v.user_id} className="cal-col" style={{ height: (to - from) * PX }}>
              {hours.flatMap((h) => [h, h + 30]).map((h) => { const hm = `${String(Math.floor(h / 60)).padStart(2, '0')}:${String(h % 60).padStart(2, '0')}`; const on = wins.some((w) => mins(w[0]) <= h && h < mins(w[1])); return <button key={h} type="button" tabIndex={-1} className={on ? '' : 'off'} style={{ top: (h - from) * PX, height: 30 * PX }} aria-label={`Agendar às ${hm} com ${v.name}`} onClick={() => setCreate({ hour: hm, vet: v.user_id })}><span>{hm}</span></button>; })}
              {day === isoDay() && now > from && now < to && <div className="cal-now" style={{ top: (now - from) * PX }} />}
              {d.offers.filter((o: any) => o.vet_id === v.user_id).map((o: any) => <div key={o.id} className="appt offer" style={pos(o)}><strong>Oferecido a {o.pet}</strong><span>até {time(o.expires_at)}</span></div>)}
              {lanes(live.filter((a: any) => a.vet_id === v.user_id)).map((a) => <button type="button" key={a.id} className={`appt ${a.status}`} style={{ ...pos(a), left: `calc(${(a.lane / a.of) * 100}% + 4px)`, width: `calc(${100 / a.of}% - 8px)` }} onClick={() => setOpen(a)}><strong>{a.pet}</strong><span>{time(a.starts_at)} {a.service}</span><span className="sr">{STATUS[a.status]}</span></button>)}
            </div>)}
          </div></div>
          <ul className="legend">{['agendado', 'confirmado', 'em_espera', 'em_atendimento', 'concluido', 'faltou'].map((s) => <li key={s}><i className={s} />{STATUS[s]}</li>)}</ul>
          {gone.length > 0 && <details className="gone"><summary>{gone.length === 1 ? '1 cancelado' : `${gone.length} cancelados`} neste dia</summary><ul>{gone.map((a: any) => <li key={a.id}>{time(a.starts_at)} {a.pet}{a.cancel_reason && `: ${a.cancel_reason}`}</li>)}</ul></details>}
        </>;
      }}</Load></>}
    {open && <AppointmentModal a={open} onClose={() => setOpen(null)} onRecord={(p, r) => nav(`/pacientes/${p}/prontuario/${r}`)} />}
    {create && <NewAppointment day={day} {...create} onClose={() => setCreate(null)} />}{addWait && <NewWait onClose={() => setAddWait(false)} />}
  </>;
}
function Waiting({ list }: { list: any[] }) {
  const [rm, setRm] = useState<any>(null); const { act } = useAct();
  if (!list.length) return <Empty title="Ninguém na lista de espera">Quando um atendimento é cancelado, a vaga é oferecida automaticamente a quem estiver aqui.</Empty>;
  return <div className="sheet table-wrap"><table><thead><tr><th>Paciente</th><th>Serviço</th><th>Disponibilidade</th><th>Vaga oferecida</th><th /></tr></thead><tbody>{list.map((w) => <tr key={w.id}>
    <td><strong>{w.pet}</strong><br /><span className="muted small">{w.tutor}{w.tutor_phone && <> <a href={whatsapp(w.tutor_phone, '')} target="_blank" rel="noreferrer">WhatsApp</a></>}</span></td><td>{w.service}{w.vet && <><br /><span className="muted small">com {w.vet}</span></>}</td><td>{plainDate(w.date_from)} a {plainDate(w.date_to)}<br /><span className="muted small">{PERIOD[w.period]}</span></td>
    <td>{w.offer ? <>{shortDateTime(w.offer.starts_at)}<br /><span className="muted small">aguarda resposta até {time(w.offer.expires_at)}</span></> : <span className="muted">Nenhuma</span>}</td><td className="end"><Button tone="quiet" size="sm" onClick={() => setRm(w)}>Remover</Button></td></tr>)}</tbody></table>
    {rm && <Confirm title={`Remover ${rm.pet} da lista?`} action="Remover" danger onClose={() => setRm(null)} onConfirm={() => act(() => api('DELETE', `/clinica/lista-espera/${rm.id}`), 'Removido da lista')}><p>{rm.pet} deixará de receber ofertas de vagas para {rm.service}.</p></Confirm>}</div>;
}
