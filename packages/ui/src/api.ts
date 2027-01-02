import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from './toast.tsx';

// Com VITE_API_URL o app roda fora do domínio da API (app nativo) e usa token em vez de cookie.
const BASE: string = import.meta.env.VITE_API_URL ?? '';
const native = !!BASE;
const KEY = 'elovet_token';

export class ApiError extends Error {
  status: number; code: string;
  constructor(status: number, message: string, code: string) { super(message); this.status = status; this.code = code; }
}
export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'x-elovet': native ? 'native' : 'web' };
  const token = native && localStorage.getItem(KEY);
  if (token) headers.authorization = `Bearer ${token}`;
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers['content-type'] = 'application/json';
  let res: Response;
  try { res = await fetch(`${BASE}/api${path}`, { method, headers, body: form ? body : body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new ApiError(0, 'Sem conexão. Verifique a internet e tente de novo.', 'rede'); }
  const data = await res.json().catch(() => null);
  if (res.status === 413 && !data) throw new ApiError(413, 'O arquivo é grande demais. Envie uma versão menor.', 'tamanho');
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'Não foi possível concluir. Tente de novo.', data?.code ?? 'erro');
  if (native && data?.token) localStorage.setItem(KEY, data.token);
  return data;
}
export const post = <T = any>(p: string, b: unknown = {}) => api<T>('POST', p, b);
export const signOut = async (scope: 'clinica' | 'tutor') => { await post('/auth/sair', { scope }).catch(() => {}); localStorage.removeItem(KEY); };
/** Fotos de celular passam fácil do limite de envio. Reduz só as grandes, antes de enviar. */
async function shrink(file: File) {
  if (!file.type.startsWith('image/') || file.size < 3.5 * 1024 * 1024) return file;
  try {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 2400 / Math.max(img.width, img.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    const g = cv.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
    const b = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/jpeg', 0.88));
    return b && b.size < file.size ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}
export const upload = async (path: string, file: File) => { const f = new FormData(); f.set('arquivo', await shrink(file)); return api('POST', path, f); };
export const publicUrl = (path: string) => `${BASE}/api${path}`;
/** Endereço de um arquivo protegido. No app nativo, o arquivo é baixado com o token. */
export async function fileUrl(path: string) {
  if (!native) return publicUrl(path);
  const r = await fetch(publicUrl(path), { headers: { authorization: `Bearer ${localStorage.getItem(KEY)}` } });
  if (!r.ok) throw new ApiError(r.status, 'Não foi possível abrir o arquivo.', 'arquivo');
  return URL.createObjectURL(await r.blob());
}
export const isNative = native;

export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 5000, retry: (n, e) => n < 2 && !((e as ApiError).status >= 400 && (e as ApiError).status < 500), refetchOnWindowFocus: true } } });
/** Lê da API e mantém a tela em dia com o outro lado (clínica ou tutor). */
export const useApi = <T = any>(path: string | null, live = true) =>
  useQuery<T, ApiError>({ queryKey: [path], queryFn: () => api<T>('GET', path!), enabled: !!path, refetchInterval: live ? 20_000 : false });
/** Executa uma ação, mostra o resultado e atualiza as telas abertas. */
export function useAct() {
  const qc = useQueryClient();
  const m = useMutation<unknown, ApiError, { fn: () => Promise<unknown>; done?: string }>({
    mutationFn: ({ fn }) => fn(),
    onSuccess: (_, v) => { if (v.done) toast(v.done); },
    onError: (e) => toast(e.message, 'erro'),
    onSettled: () => qc.invalidateQueries(),
  });
  return { busy: m.isPending, act: (fn: () => Promise<unknown>, done?: string) => m.mutateAsync({ fn, done }).then(() => true, () => false) };
}
