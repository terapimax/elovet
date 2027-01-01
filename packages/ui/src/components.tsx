import { createContext, useContext, useEffect, useId, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { Bird, Cat, Dog, PawPrint, Rabbit, Turtle, X } from 'lucide-react';
import { ApiError, fileUrl, isNative, publicUrl, queryClient } from './api.ts';
import { BRAND } from './brand.ts';
import { toast } from './toast.tsx';

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

/** Dois elos entrelaçados: clínica e tutor. */
export const Mark = ({ size = 28 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
    <path d="M17.6 21.2A7.5 7.5 0 1 1 18.4 11.6" strokeLinecap="round" /><circle cx="20.5" cy="16" r="7.5" />
  </svg>
);
export const Logo = ({ clinic }: { clinic?: { name: string; slug: string; has_logo?: boolean } | null }) => (
  <span className="logo">{clinic?.has_logo ? <img src={publicUrl(`/publico/clinica/${clinic.slug}/logo`)} alt="" /> : <Mark />}<span>{clinic?.name ?? BRAND}</span></span>
);

export function Button({ tone = 'solid', size, className, type = 'button', ...p }: ComponentProps<'button'> & { tone?: 'solid' | 'line' | 'quiet' | 'danger'; size?: 'sm' }) {
  return <button type={type} className={cx('btn', tone, size, className)} {...p} />;
}
export const Badge = ({ tone = 'neutral', children }: { tone?: 'neutral' | 'brand' | 'amber' | 'red' | 'green'; children: ReactNode }) => <span className={`badge ${tone}`}>{children}</span>;
export const statusTone = (s: string) => ({ agendado: 'amber', confirmado: 'brand', em_espera: 'brand', em_atendimento: 'brand', concluido: 'green', cancelado: 'neutral', faltou: 'red', enviado: 'amber', aprovado: 'green', recusado: 'neutral', melhorando: 'green', estavel: 'brand', atencao: 'amber', critico: 'red' } as const)[s] ?? 'neutral';

export const Empty = ({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) => <div className="empty"><strong>{title}</strong>{children && <p>{children}</p>}{action}</div>;
export const Loading = () => <div className="loading" role="status"><Mark size={34} /><span className="sr">Carregando</span></div>;
/** Mostra carregamento e erro de uma leitura; renderiza o conteúdo quando há dados. */
export function Load<T>({ q, children }: { q: { data?: T; error: ApiError | null; refetch: () => unknown }; children: (d: T) => ReactNode }) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error) return <Empty title="Não foi possível carregar" action={<Button tone="line" onClick={() => q.refetch()}>Tentar de novo</Button>}>{q.error.message}</Empty>;
  return <Loading />;
}

const ICON: Record<string, typeof Dog> = { cao: Dog, gato: Cat, ave: Bird, roedor: Rabbit, reptil: Turtle };
/** Foto do animal. O anel mostra quanto dos cuidados do dia já foi feito. */
export function PetAvatar({ species, src, size = 44, progress }: { species: string; src?: string | null; size?: number; progress?: number }) {
  const I = ICON[species] ?? PawPrint;
  const url = useFile(src);
  const r = size / 2 + 4; const len = 2 * Math.PI * r;
  return (
    <span className="avatar" style={{ width: size, height: size }}>
      {url ? <img src={url} alt="" /> : <I size={size * 0.5} strokeWidth={1.6} aria-hidden="true" />}
      {progress !== undefined && (
        <svg className="ring" width={size + 14} height={size + 14} viewBox={`${-size / 2 - 7} ${-size / 2 - 7} ${size + 14} ${size + 14}`} aria-hidden="true">
          <circle r={r} />{progress > 0 && <circle className="on" r={r} strokeDasharray={`${len * Math.min(1, progress)} ${len}`} transform="rotate(-90)" />}
        </svg>)}
    </span>
  );
}
export function useFile(path?: string | null) {
  const [u, set] = useState<string | null>(path && !isNative ? publicUrl(path) : null);
  useEffect(() => {
    if (!path) { set(null); return; }
    let on = true; let blob = '';
    fileUrl(path).then((x) => { blob = x; if (on) set(x); else if (isNative) URL.revokeObjectURL(x); }).catch(() => on && set(null));
    return () => { on = false; if (isNative && blob) URL.revokeObjectURL(blob); };
  }, [path]);
  return u;
}

// ── Formulários ──
const FormCtx = createContext<{ error: ApiError | null; busy: boolean }>({ error: null, busy: false });
export type Values = Record<string, string>;
/** Coleta os campos, envia e mostra o erro no campo certo (a API devolve o nome do campo em "code"). */
export function Form({ onSubmit, done, submit, onCancel, children, className, footer }: { onSubmit: (v: Values, data: FormData) => Promise<unknown>; done?: string; submit: ReactNode; onCancel?: () => void; children: ReactNode; className?: string; footer?: ReactNode }) {
  const [error, setError] = useState<ApiError | null>(null); const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  const go = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); e.stopPropagation();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    setBusy(true); setError(null);
    try { await onSubmit(Object.fromEntries([...data].filter(([, v]) => typeof v === 'string')) as Values, data); if (done) toast(done); await queryClient.invalidateQueries(); }
    catch (x) { setError(x instanceof ApiError ? x : new ApiError(0, x instanceof Error ? x.message : 'Algo deu errado.', 'erro')); }
    finally { setBusy(false); }
  };
  const field = error && ref.current?.elements.namedItem(error.code);
  useEffect(() => { if (error) { const el = ref.current?.elements.namedItem(error.code); if (el instanceof HTMLElement) el.focus(); } }, [error]);
  return (
    <FormCtx value={{ error, busy }}>
      <form ref={ref} onSubmit={go} className={cx('form', className)} noValidate>
        {children}
        {error && !field && <p className="form-error" role="alert">{error.message}</p>}
        <div className="form-actions">{footer}{onCancel && <Button tone="quiet" onClick={onCancel}>Voltar</Button>}<Button type="submit" disabled={busy}>{busy ? 'Salvando…' : submit}</Button></div>
      </form>
    </FormCtx>
  );
}
type FieldProps = { label: string; name: string; hint?: ReactNode; wide?: boolean };
export function Field({ label, name, hint, wide, as, children, ...p }: FieldProps & { as?: 'textarea' | 'select'; children?: ReactNode } & Omit<ComponentProps<'input'>, 'name' | 'children'> & { rows?: number }) {
  const { error } = useContext(FormCtx); const id = useId();
  const bad = error?.code === name;
  const a = { id, name, 'aria-invalid': bad || undefined, 'aria-describedby': bad ? `${id}e` : hint ? `${id}h` : undefined, ...p } as any;
  return (
    <div className={cx('field', wide && 'wide')}>
      <label htmlFor={id}>{label}</label>
      {as === 'textarea' ? <textarea rows={3} {...a} /> : as === 'select' ? <select {...a}>{children}</select> : <input {...a} />}
      {bad ? <p className="field-error" id={`${id}e`} role="alert">{error!.message}</p> : hint && <p className="hint" id={`${id}h`}>{hint}</p>}
    </div>
  );
}
export const Check = ({ label, name, hint, ...p }: { label: ReactNode; name: string; hint?: string } & ComponentProps<'input'>) => {
  const { error } = useContext(FormCtx);
  return <label className="check"><input type="checkbox" name={name} {...p} /><span>{label}{hint && <small>{hint}</small>}{error?.code === name && <span className="field-error" role="alert">{error.message}</span>}</span></label>;
};

/** Janela sobre a página. Usa <dialog>, que prende o foco e fecha com Esc. */
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null); const id = useId();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className={cx('modal', wide && 'wide')} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header><h2 id={id}>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar"><X size={20} /></button></header>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}
export function Confirm({ title, children, action, danger, onClose, onConfirm }: { title: string; children: ReactNode; action: string; danger?: boolean; onClose: () => void; onConfirm: () => Promise<unknown> }) {
  const [busy, set] = useState(false);
  return <Modal title={title} onClose={onClose}><div className="prose">{children}</div><div className="form-actions"><Button tone="quiet" onClick={onClose}>Voltar</Button><Button tone={danger ? 'danger' : 'solid'} disabled={busy} onClick={async () => { set(true); await onConfirm(); set(false); onClose(); }}>{action}</Button></div></Modal>;
}
export function Copy({ value, label = 'Copiar link' }: { value: string; label?: string }) {
  return <div className="copy"><input readOnly value={value} aria-label="Link" onFocus={(e) => e.target.select()} /><Button tone="line" onClick={() => navigator.clipboard.writeText(value).then(() => toast('Link copiado'), () => toast('Selecione o link e copie manualmente.', 'erro'))}>{label}</Button></div>;
}
export function UploadButton({ label, accept, onFile, busy, tone = 'line' }: { label: string; accept: string; onFile: (f: File) => void; busy?: boolean; tone?: 'line' | 'quiet' }) {
  return <label className={cx('btn', tone, 'sm', busy && 'off')}>{busy ? 'Enviando…' : label}<input className="sr" type="file" accept={accept} disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} /></label>;
}
export function Tabs({ tabs, value, onChange }: { tabs: [string, string, number?][]; value: string; onChange: (v: string) => void }) {
  return <nav className="tabs" aria-label="Seções">{tabs.map(([k, l, n]) => <button key={k} type="button" aria-current={k === value ? 'page' : undefined} onClick={() => onChange(k)}>{l}{!!n && <b>{n}</b>}</button>)}</nav>;
}
