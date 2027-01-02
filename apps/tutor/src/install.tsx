import { useState, useSyncExternalStore } from 'react';
import { Download } from 'lucide-react';
import { Button, isNative, Modal } from '@elovet/ui';

type Prompt = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
// O iPad se apresenta como Mac, mas tem tela de toque.
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const android = /Android/.test(navigator.userAgent);

let ready: Prompt | null = null; let done = isNative || standalone();
const subs = new Set<() => void>(); const tell = () => subs.forEach((f) => f());
// O navegador avisa uma vez só, às vezes antes de a tela existir. Por isso este arquivo é carregado primeiro em main.tsx.
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ready = e as Prompt; done = false; tell(); });
addEventListener('appinstalled', () => { ready = null; done = true; tell(); });

/** 'direto': o navegador instala com um toque. 'ios' e 'android': mostramos o caminho pelo menu. */
type Way = 'direto' | 'ios' | 'android' | null;
const way = (): Way => (done ? null : ready ? 'direto' : ios ? 'ios' : android ? 'android' : null);
const useWay = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, way);

const KEY = 'elovet_instalar_depois';
const later = () => { try { return Date.now() - Number(localStorage.getItem(KEY) ?? 0) < 30 * 864e5; } catch { return false; } };

export function Install({ dismissible }: { dismissible?: boolean }) {
  const w = useWay(); const [help, setHelp] = useState<Way>(null); const [hidden, hide] = useState(() => !!dismissible && later());
  if (!w || hidden) return null;
  const go = async () => {
    if (!ready) return setHelp(w);
    const p = ready; await p.prompt(); const { outcome } = await p.userChoice;
    ready = null; if (outcome === 'accepted') done = true; tell(); // O mesmo convite não pode ser usado duas vezes.
  };
  return <section className="card install"><div className="row"><span className="tick"><Download size={18} aria-hidden="true" /></span><div className="grow"><h2>Instale o app</h2><p className="muted">Fica na tela inicial e abre em tela cheia.</p></div></div>
    <div className="row"><Button size="sm" onClick={go}>Instalar</Button>{dismissible && <Button size="sm" tone="quiet" onClick={() => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* navegação privada */ } hide(true); }}>Agora não</Button>}</div>
    {help && <Modal title={help === 'ios' ? 'Instalar no iPhone ou iPad' : 'Instalar no Android'} onClose={() => setHelp(null)}><ol className="steps">{help === 'ios'
      ? <><li>No Safari, toque em <strong>Compartilhar</strong>, o quadrado com uma seta para cima. Se ele não aparecer, toque antes nos três pontinhos.</li><li>Role a lista e toque em <strong>Adicionar à Tela de Início</strong>.</li><li>Toque em <strong>Adicionar</strong>.</li></>
      : <><li>Toque no <strong>menu</strong> do navegador, em geral três pontinhos.</li><li>Toque em <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.</li><li>Confirme em <strong>Instalar</strong>.</li></>}</ol>
      <p className="muted small">{help === 'ios' ? 'Se você abriu este link dentro de outro aplicativo, abra primeiro no Safari.' : 'Se você abriu este link dentro de outro aplicativo, abra primeiro no Chrome.'}</p></Modal>}
  </section>;
}
