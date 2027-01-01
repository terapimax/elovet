const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const lum = (h: string) => { const [r, g, b] = rgb(h).map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05); };
/** Escurece a cor da clínica até o texto branco ficar legível sobre ela e ela ficar legível sobre o marfim. */
export function readable(color: string) {
  let c = color;
  for (let i = 0; i < 30 && ratio(c, '#f7f2e7') < 5; i++) c = hex(rgb(c).map((v) => v * 0.93));
  return c;
}
export function applyBrand(color = '#0f4c4f', el: HTMLElement = document.documentElement) { el.style.setProperty('--brand', readable(color)); }
