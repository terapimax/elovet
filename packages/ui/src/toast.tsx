import { useSyncExternalStore } from 'react';
type T = { id: number; text: string; tone: 'ok' | 'erro' };
let items: T[] = []; let n = 0;
const subs = new Set<() => void>();
const set = (v: T[]) => { items = v; subs.forEach((f) => f()); };
export function toast(text: string, tone: T['tone'] = 'ok') {
  const id = ++n;
  set([...items.filter((i) => i.text !== text), { id, text, tone }].slice(-3));
  setTimeout(() => set(items.filter((i) => i.id !== id)), tone === 'erro' ? 7000 : 3500);
}
export function Toasts() {
  const list = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => items);
  return <div className="toasts" role="status" aria-live="polite">{list.map((t) => <div key={t.id} className={`toast ${t.tone}`}>{t.text}</div>)}</div>;
}
