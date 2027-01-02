import { mkdir, writeFile } from 'node:fs/promises';
import nodemailer from 'nodemailer';
import { BRAND } from './brand.ts';
import { env, onVercel } from './env.ts';

const transport = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : null;
/** Sem SMTP, só o uso local funciona: o e-mail vira um arquivo em .data/emails. */
export const mailEnabled = !!transport || !onVercel;
export async function sendMail(to: string, subject: string, text: string) {
  if (transport) { await transport.sendMail({ from: env.MAIL_FROM || BRAND, to, subject, text }); return; }
  if (process.env.NODE_ENV === 'test') { outbox.push({ to, subject, text }); return; }
  const dir = new URL('../../../.data/emails/', import.meta.url);
  await mkdir(dir, { recursive: true });
  await writeFile(new URL(`${Date.now()}.txt`, dir), `Para: ${to}\nAssunto: ${subject}\n\n${text}\n`);
}
export const outbox: { to: string; subject: string; text: string }[] = [];
