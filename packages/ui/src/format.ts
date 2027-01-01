let TZ = 'America/Sao_Paulo';
export const setTimezone = (tz: string) => { TZ = tz; };
type D = string | Date;
const f = (o: Intl.DateTimeFormatOptions) => (d: D) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, ...o }).format(new Date(d));
export const time = f({ hour: '2-digit', minute: '2-digit' });
export const dayMonth = f({ day: '2-digit', month: 'short' });
export const fullDate = f({ day: '2-digit', month: 'long', year: 'numeric' });
export const shortDateTime = (d: D) => `${f({ day: '2-digit', month: '2-digit' })(d)} às ${time(d)}`;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const weekday = (d: D) => cap(f({ weekday: 'long', day: 'numeric', month: 'long' })(d));
/** Data (AAAA-MM-DD) no fuso da clínica. */
export const isoDay = (d: D = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(new Date(d));
export const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Uma data sem hora, formatada sem deslocar pelo fuso. */
export const plainDate = (iso?: string | null) => (iso ? iso.split('-').reverse().join('/') : '');
export const dayLabel = (iso: string) => { const t = isoDay(); return iso === t ? 'Hoje' : iso === addDays(t, 1) ? 'Amanhã' : iso === addDays(t, -1) ? 'Ontem' : weekday(`${iso}T15:00:00Z`); };
export const relDay = (d: D) => `${dayLabel(isoDay(d))}, ${time(d)}`;
/** Converte data e hora digitadas no fuso da clínica para um instante. */
export function instant(day: string, hm: string) {
  const guess = new Date(`${day}T${hm}:00Z`);
  const shown = new Date(`${new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, dateStyle: 'short', timeStyle: 'medium' }).format(guess).replace(' ', 'T')}Z`);
  return new Date(guess.getTime() * 2 - shown.getTime()).toISOString();
}
export const minutesOf = (d: D) => { const [h, m] = time(d).split(':').map(Number); return h! * 60 + m!; };
export const money = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
/** "1.234,56" → 123456. Devolve NaN quando não é um valor. */
export const parseMoney = (s: string) => { const t = s.replace(/[R$\s]/g, ''); return /^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(t) ? Math.round(Number(/,/.test(t) || /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t) * 100) : NaN; };
export const parseNum = (s: string) => (s.trim() ? Number(s.trim().replace(',', '.')) : undefined);
export const kg = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kg`;
export function age(birth?: string | null) {
  if (!birth) return null;
  const [y, m, d] = birth.split('-').map(Number); const [Y, M, D] = isoDay().split('-').map(Number);
  const months = (Y! - y!) * 12 + M! - m! - (D! < d! ? 1 : 0);
  if (months < 1) return 'menos de 1 mês';
  if (months < 24) return months === 1 ? '1 mês' : `${months} meses`;
  return `${Math.floor(months / 12)} anos`;
}
export const SPECIES: Record<string, string> = { cao: 'Cão', gato: 'Gato', ave: 'Ave', roedor: 'Roedor', reptil: 'Réptil', outro: 'Outro' };
export const STATUS: Record<string, string> = { agendado: 'A confirmar', confirmado: 'Confirmado', em_espera: 'Na recepção', em_atendimento: 'Em atendimento', concluido: 'Concluído', cancelado: 'Cancelado', faltou: 'Não compareceu' };
export const CONDITION: Record<string, string> = { melhorando: 'Melhorando', estavel: 'Estável', atencao: 'Requer atenção', critico: 'Crítico' };
export const QUOTE: Record<string, string> = { enviado: 'Aguardando resposta', aprovado: 'Aprovado', recusado: 'Recusado', cancelado: 'Cancelado' };
export const METHOD: Record<string, string> = { pix: 'Pix', dinheiro: 'Dinheiro', debito: 'Débito', credito: 'Crédito', transferencia: 'Transferência' };
export const ANSWER: Record<string, string> = { melhora: 'Apresentou melhora', igual: 'Continua igual', contato: 'Quer falar com a equipe' };
export const PERIOD: Record<string, string> = { manha: 'Manhã', tarde: 'Tarde', qualquer: 'Qualquer horário' };
export const every = (h: number) => (h === 24 ? 'uma vez ao dia' : h % 24 === 0 ? `a cada ${h / 24} dias` : h === 1 ? 'a cada hora' : `a cada ${h} horas`);
export const whatsapp = (phone: string | null | undefined, text: string) => { const n = (phone ?? '').replace(/\D/g, ''); return `https://wa.me/${n ? (n.length <= 11 ? `55${n}` : n) : ''}?text=${encodeURIComponent(text)}`; };
