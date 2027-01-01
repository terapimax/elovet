import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, ANSWER, dayLabel, Empty, every, isoDay, Load, plainDate, shortDateTime, useApi } from '@elovet/ui';
import { Dose, FollowUp } from '../care.tsx';
import { useMe } from '../me.ts';

export function Care() {
  const [day, setDay] = useState(isoDay()); const q = useApi(`/tutor/cuidados?dia=${day}`); const multi = useMe().pets.length > 1;
  return <><header className="head"><h1>Cuidados</h1></header><div className="day-nav"><button type="button" className="icon-btn" aria-label="Dia anterior" onClick={() => setDay(addDays(day, -1))}><ChevronLeft /></button><h2>{dayLabel(day)}</h2><button type="button" className="icon-btn" aria-label="Próximo dia" onClick={() => setDay(addDays(day, 1))}><ChevronRight /></button></div>
    <Load q={q}>{(d: any) => { const open = d.followups.filter((f: any) => !f.answer), done = d.followups.filter((f: any) => f.answer); return <div className="stack">{open.map((f: any) => <FollowUp key={f.id} f={f} />)}
      <section className="card">{d.doses.length ? <ul>{d.doses.map((x: any) => <Dose key={x.id} d={x} showPet={multi} />)}</ul> : <Empty title="Nenhuma dose neste dia">Quando o veterinário prescrever, os horários aparecem aqui.</Empty>}</section>
      {d.treatments.length > 0 && <section className="card"><h2>Tratamentos em andamento</h2><ul className="list">{d.treatments.map((t: any) => <li key={t.id}><div className="grow"><strong>{t.medication}</strong><p className="small muted">{t.pet}, {t.dose}, {every(t.every_hours)}, até {plainDate(isoDay(t.ends_at))}</p><progress max={t.total} value={t.given} aria-label="Progresso do tratamento" /><p className="small">{t.given} de {t.total} doses</p></div></li>)}</ul></section>}
      {done.length > 0 && <section className="card"><h2>Suas respostas à clínica</h2><ul className="list">{done.slice(0, 10).map((f: any) => <li key={f.id}><div><strong>{f.pet}: {ANSWER[f.answer]}</strong><p className="small muted">{f.answered_by}, {shortDateTime(f.answered_at)}</p>{f.comment && <p className="small">{f.comment}</p>}</div></li>)}</ul></section>}</div>; }}</Load></>;
}
