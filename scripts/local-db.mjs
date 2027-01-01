// Sobe um PostgreSQL local em .data/pg (porta 54329). Alternativa: aponte DATABASE_URL para qualquer Postgres 15+.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, chownSync } from 'node:fs';
import { resolve } from 'node:path';

const base = '/usr/lib/postgresql';
const bin = process.env.PG_BIN ?? (existsSync(base) ? `${base}/${readdirSync(base).sort().at(-1)}/bin` : '');
const root = process.getuid?.() === 0;
const dir = process.env.PG_DIR ?? (root ? '/var/lib/postgresql/elovet' : resolve('.data/pg'));
const run = (cmd, args) => root
  ? execFileSync('runuser', ['-u', 'postgres', '--', `${bin}/${cmd}`, ...args], { stdio: 'inherit', cwd: '/' })
  : execFileSync(bin ? `${bin}/${cmd}` : cmd, args, { stdio: 'inherit' });

if (!existsSync(`${dir}/PG_VERSION`)) {
  mkdirSync(dir, { recursive: true });
  if (root) chownSync(dir, Number(execFileSync('id', ['-u', 'postgres'])), Number(execFileSync('id', ['-g', 'postgres'])));
  run('initdb', ['-D', dir, '-U', 'elovet_owner', '-A', 'trust', '-E', 'UTF8', '--no-instructions']);
}
if (process.argv[2] === 'stop') run('pg_ctl', ['-D', dir, 'stop', '-m', 'fast']);
else {
  run('pg_ctl', ['-D', dir, '-w', '-l', `${dir}/log`, '-o', "-p 54329 -c listen_addresses=127.0.0.1 -c unix_socket_directories=/tmp", 'start']);
  try { run('createdb', ['-h', '127.0.0.1', '-p', '54329', '-U', 'elovet_owner', 'elovet']); } catch { /* já existe */ }
}
