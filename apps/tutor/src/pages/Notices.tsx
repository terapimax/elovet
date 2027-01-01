import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Empty, Load, post, queryClient, relDay, useApi } from '@elovet/ui';

export function Notices() {
  const q = useApi<any[]>('/tutor/avisos', false); const [fresh, setFresh] = useState<Set<string>>(); const ready = !!q.data;
  // Marca como lidos ao abrir, mas mantém o destaque do que era novo nesta visita.
  useEffect(() => { if (!q.data || fresh) return; const n = q.data.filter((x) => !x.read_at).map((x) => x.id); setFresh(new Set(n)); if (n.length) post('/tutor/avisos/lidos').then(() => queryClient.invalidateQueries({ queryKey: ['/tutor/eu'] }), () => {}); }, [ready]);
  return <><header className="head"><h1>Avisos</h1></header><Load q={q}>{(l) => l.length ? <ul className="notices">{l.map((n) => <li key={n.id} className={fresh?.has(n.id) ? 'new' : ''}><Link to={n.link ?? '/'}><strong>{n.title}</strong>{n.body && <span>{n.body}</span>}<span className="small muted">{relDay(n.created_at)}</span></Link></li>)}</ul> : <Empty title="Nenhum aviso">Lembretes, resultados e mensagens da clínica aparecem aqui.</Empty>}</Load></>;
}
