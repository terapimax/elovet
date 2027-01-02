import type { Context } from 'hono';
import type { Db, Row } from './db.ts';
import { env } from './env.ts';
import { Fail, notFound } from './http.ts';

const MAX = env.MAX_UPLOAD_MB * 1024 * 1024;
// O tipo vem do conteúdo, não do nome enviado. SVG e HTML ficam de fora por poderem carregar scripts.
function sniff(b: Buffer) {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
}
export async function readUpload(c: Context, kind: 'logo' | 'foto' | 'exame') {
  const f = (await c.req.parseBody())['arquivo'];
  if (!(f instanceof File) || !f.size) throw new Fail(422, 'Escolha um arquivo.', 'arquivo');
  if (f.size > MAX) throw new Fail(413, `O arquivo passa de ${env.MAX_UPLOAD_MB} MB. Envie uma versão menor.`, 'arquivo');
  const bytes = Buffer.from(await f.arrayBuffer());
  const mime = sniff(bytes);
  if (!mime || (mime === 'application/pdf' && kind !== 'exame')) throw new Fail(415, kind === 'exame' ? 'Envie um PDF, JPG, PNG ou WebP.' : 'Envie uma imagem JPG, PNG ou WebP.', 'arquivo');
  return { bytes, mime, kind, name: f.name.slice(0, 150) || 'arquivo' };
}
export const saveFile = async (db: Db, row: Row) => (await db.insert('files', row, 'id'))!.id as string;
export async function sendFile(c: Context, db: Db, id: string) {
  const f = await db.one('select mime, name, bytes from files where id=$1', [id]);
  if (!f) throw notFound('Arquivo');
  return c.body(new Uint8Array(f.bytes), 200, { 'content-type': f.mime, 'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    'cache-control': 'private, max-age=86400', 'content-security-policy': "default-src 'none'; sandbox" });
}
