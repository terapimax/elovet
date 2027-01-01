import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Plus, X } from 'lucide-react';
import { addDays, age, api, Badge, Button, Confirm, Empty, Field, Form, instant, isoDay, kg, Load, parseNum, PetAvatar, plainDate, post, SPECIES, time, useAct, useApi, type Values } from '@elovet/ui';
import { photo } from '../me.ts';
import { RxModal } from './Patient.tsx';

const body = (v: Values) => ({ complaint: v.complaint, anamnesis: v.anamnesis, exam: v.exam, diagnosis: v.diagnosis, conduct: v.conduct, guidance: v.guidance, internal_notes: v.internal_notes, weight_kg: parseNum(v.weight_kg ?? '') ?? null, temperature_c: parseNum(v.temperature_c ?? '') ?? null, heart_rate: parseNum(v.heart_rate ?? '') ?? null, resp_rate: parseNum(v.resp_rate ?? '') ?? null });
export function RecordPage() {
  const { id, rid } = useParams(); const q = useApi(`/clinica/pacientes/${id}`, false);
  return <Load q={q}>{(d: any) => { const r = d.records.find((x: any) => x.id === rid); if (!r || r.status !== 'rascunho') return <Empty title="Este atendimento já foi finalizado" action={<Link className="btn line" to={`/pacientes/${id}`}>Ver prontuário</Link>} />; return <Editor d={d} r={r} />; }}</Load>;
}
function Editor({ d, r: initial }: { d: any; r: any }) {
  const [r] = useState(initial); const p = d.pet; const nav = useNavigate(); const { act } = useAct(); const [rx, setRx] = useState(false); const [exam, setExam] = useState(''); const [drop, setDrop] = useState(false);
  const [saved, setSaved] = useState<string>('Rascunho salvo automaticamente'); const box = useRef<HTMLDivElement>(null); const timer = useRef<number>(undefined); const final = useRef(false); const dirty = useRef(false);
  const [fu, setFu] = useState([{ k: 1, days: '2', hour: '10:00' }]); const last = d.weights.at(-1); const prev = d.records.filter((x: any) => x.status === 'finalizado').slice(0, 3); const rxs = d.prescriptions.filter((x: any) => x.record_id === r.id); const exs = d.exams;
  const save = async () => {
    const f = box.current?.querySelector('form'); if (!f || final.current) return;
    dirty.current = false; setSaved('Salvando…');
    try { await api('PATCH', `/clinica/prontuarios/${r.id}`, body(Object.fromEntries(new FormData(f)) as Values)); setSaved(`Rascunho salvo às ${time(new Date())}`); } catch (e: any) { dirty.current = true; setSaved(`Não salvo: ${e.message}`); }
  };
  const touch = () => { dirty.current = true; clearTimeout(timer.current); timer.current = window.setTimeout(save, 1200); };
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    addEventListener('beforeunload', warn);
    return () => { removeEventListener('beforeunload', warn); clearTimeout(timer.current); };
  }, []);
  const leave = async (to: string) => { clearTimeout(timer.current); if (dirty.current) await save(); nav(to); };
  return <div className="editor" ref={box}>
    <header className="page-head"><div className="row"><PetAvatar species={p.species} src={photo(p.photo_file_id)} size={56} /><div><h1>Atendimento de {p.name}</h1><p className="muted small" role="status">{saved}</p></div></div><div className="row wrap"><Button tone="quiet" onClick={() => setDrop(true)}>Descartar</Button><Button tone="line" onClick={() => leave(`/pacientes/${p.id}`)}>Sair e manter rascunho</Button></div></header>
    <div className="editor-grid"><div onInput={(e) => { if (!(e.target as HTMLElement).closest('.fu')) touch(); }}><Form className="sheet record-form" submit="Finalizar atendimento" onSubmit={async (v) => {
      clearTimeout(timer.current); final.current = true;
      try { await post(`/clinica/prontuarios/${r.id}/finalizar`, { ...body(v), followups: fu.map((f) => ({ question: `Como ${p.name} está hoje?`, scheduled_at: instant(addDays(isoDay(), Number(f.days)), f.hour) })) }); } catch (e) { final.current = false; throw e; }
      dirty.current = false; nav(`/pacientes/${p.id}`);
    }} done="Atendimento finalizado. O tutor já pode ver o resumo.">
      <Field label="Queixa principal" name="complaint" defaultValue={r.complaint ?? ''} wide /><Field as="textarea" label="Anamnese" name="anamnesis" defaultValue={r.anamnesis ?? ''} rows={4} wide />
      <div className="vitals"><Field label="Peso (kg)" name="weight_kg" inputMode="decimal" defaultValue={r.weight_kg?.toLocaleString('pt-BR', { useGrouping: false }) ?? ''} placeholder={last ? String(last.kg).replace('.', ',') : ''} /><Field label="Temp. (°C)" name="temperature_c" inputMode="decimal" defaultValue={r.temperature_c?.toLocaleString('pt-BR') ?? ''} /><Field label="FC (bpm)" name="heart_rate" inputMode="numeric" defaultValue={r.heart_rate ?? ''} /><Field label="FR (mpm)" name="resp_rate" inputMode="numeric" defaultValue={r.resp_rate ?? ''} /></div>
      <Field as="textarea" label="Exame físico" name="exam" defaultValue={r.exam ?? ''} rows={4} wide /><Field as="textarea" label="Diagnóstico ou suspeita" name="diagnosis" defaultValue={r.diagnosis ?? ''} rows={2} wide /><Field as="textarea" label="Conduta" name="conduct" defaultValue={r.conduct ?? ''} rows={3} wide />
      <div className="to-tutor"><Field as="textarea" label="Orientações ao tutor" name="guidance" defaultValue={r.guidance ?? ''} rows={3} wide hint="Aparece em destaque no aplicativo." /></div><Field as="textarea" label="Nota interna" name="internal_notes" defaultValue={r.internal_notes ?? ''} rows={2} wide hint="Visível somente para a equipe clínica." />
      <fieldset className="fu"><legend>Acompanhamento pós-consulta</legend><p className="hint">O tutor recebe “Como {p.name} está hoje?” no aplicativo.</p>{fu.map((f) => <div key={f.k} className="row"><label>Depois de <input type="number" min={1} max={90} aria-label="Dias" value={f.days} onChange={(e) => setFu(fu.map((x) => (x.k === f.k ? { ...x, days: e.target.value } : x)))} /> {f.days === '1' ? 'dia' : 'dias'}, às <input type="time" aria-label="Horário" value={f.hour} onChange={(e) => setFu(fu.map((x) => (x.k === f.k ? { ...x, hour: e.target.value } : x)))} /></label><button type="button" className="icon-btn" aria-label="Remover pergunta" onClick={() => setFu(fu.filter((x) => x.k !== f.k))}><X size={18} /></button></div>)}{fu.length < 5 && <Button size="sm" tone="line" onClick={() => setFu([...fu, { k: Date.now(), days: '7', hour: '10:00' }])}><Plus size={16} />Programar pergunta</Button>}</fieldset>
      <p className="hint">Depois de finalizado, o prontuário não pode ser alterado. Correções entram como adendo.</p></Form></div>
      <aside className="stack"><section className="sheet block"><h2>{p.name}</h2><p className="small muted">{[SPECIES[p.species], p.breed, age(p.birth_date), last && `${kg(last.kg)} em ${plainDate(last.measured_on)}`].filter(Boolean).join(', ')}</p>{p.allergies && <p><Badge tone="amber">Atenção: {p.allergies}</Badge></p>}</section>
        <section className="sheet block"><header><h2>Receitas</h2><Button size="sm" tone="line" onClick={() => setRx(true)}>Prescrever</Button></header>{rxs.flatMap((x: any) => x.items).map((i: any) => <p key={i.id} className="small">{i.medication}, {i.dose}</p>)}{!rxs.length && <p className="small muted">Nenhuma neste atendimento.</p>}</section>
        <section className="sheet block"><h2>Exames</h2>{exs.filter((e: any) => e.status === 'solicitado').map((e: any) => <p key={e.id} className="small">{e.name}, solicitado</p>)}<div className="copy"><input aria-label="Novo exame" placeholder="Nome do exame" value={exam} onChange={(e) => setExam(e.target.value)} /><Button tone="line" size="sm" disabled={!exam.trim()} onClick={() => act(() => post(`/clinica/pacientes/${p.id}/exames`, { name: exam, record_id: r.id }), 'Exame solicitado').then((ok) => ok && setExam(''))}>Solicitar</Button></div></section>
        <section className="sheet block"><h2>Atendimentos anteriores</h2>{prev.length ? prev.map((x: any) => <details key={x.id}><summary>{plainDate(isoDay(x.created_at))}: {x.diagnosis}</summary><p className="small pre">{x.conduct}</p></details>) : <p className="small muted">Este é o primeiro registro.</p>}</section></aside></div>
    {drop && <Confirm danger title="Descartar este rascunho?" action="Descartar" onClose={() => setDrop(false)} onConfirm={() => { clearTimeout(timer.current); final.current = true; return act(() => api('DELETE', `/clinica/prontuarios/${r.id}`), 'Rascunho descartado').then((ok) => { if (ok) { dirty.current = false; nav(`/pacientes/${p.id}`); } else final.current = false; }); }}><p>O que foi escrito neste atendimento será apagado. Não é possível recuperar.</p></Confirm>}
    {rx && <RxModal petId={p.id} recordId={r.id} onClose={() => setRx(false)} />}</div>;
}
