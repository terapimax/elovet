/** Faixa da demonstração. Só existe quando a publicação não tem banco (ver scripts/vercel-build.mjs). */
export function DemoBar({ at }: { at: 'clinica' | 'tutor' }) {
  if (!import.meta.env.VITE_DEMO) return null;
  const go = (on: boolean) => ({ 'aria-current': on ? 'page' as const : undefined });
  return <div className="demo-bar" role="note"><span>Demonstração<i> com dados fictícios. As alterações são temporárias.</i></span>
    <nav aria-label="Demonstração"><a href="/" {...go(at === 'clinica')}>Painel da clínica</a><a href="/app/" {...go(at === 'tutor')}>App do tutor</a></nav></div>;
}
