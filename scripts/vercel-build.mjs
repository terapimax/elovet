// Gera .vercel/output (Build Output API): telas estáticas, uma função com a API e as rotas entre elas.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';

process.env.VERCEL ??= '1';
const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}.vercel/output`;
const run = (cmd, ...args) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit' });
const stop = (m) => { console.error(`\n${m}\n`); process.exit(1); };

const demo = process.env.DEMO_PASSWORD;
if (demo !== undefined && (demo.length < 10 || demo === 'demonstracao-2027'))
  stop('DEMO_PASSWORD precisa ter pelo menos 10 caracteres e ser diferente da senha que aparece no repositório.');

run('npm', 'run', 'build');
rmSync(out, { recursive: true, force: true });
cpSync(`${root}apps/clinica/dist`, `${out}/static`, { recursive: true });
cpSync(`${root}apps/tutor/dist`, `${out}/static/app`, { recursive: true });

const fn = `${out}/functions/api.func`;
mkdirSync(fn, { recursive: true });
const bundle = await rolldown({ input: `${root}apps/api/src/vercel.ts`, platform: 'node', external: ['pg-native'] });
await bundle.write({ file: `${fn}/index.mjs`, format: 'esm', codeSplitting: false });
await bundle.close();
writeFileSync(`${fn}/.vc-config.json`, JSON.stringify({
  runtime: `nodejs${process.versions.node.split('.')[0]}.x`, handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false,
  regions: ['gru1'], maxDuration: 30, // São Paulo, perto do banco
}));

const csp = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
writeFileSync(`${out}/config.json`, JSON.stringify({
  version: 3,
  routes: [
    // A API define os próprios cabeçalhos em app.ts.
    { src: '^/(?!api(?:/|$)).*$', headers: { 'content-security-policy': csp, 'referrer-policy': 'same-origin', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'x-robots-tag': 'noindex' }, continue: true },
    { src: '^/(?:app/)?assets/.*$', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
    { src: '^/api(?:/.*)?$', dest: '/api' },
    { handle: 'filesystem' },
    { src: '^/(?:app/)?assets/.*$', status: 404, headers: { 'cache-control': 'no-store' } },
    { src: '^/app(?:/.*)?$', dest: '/app/index.html' },
    { src: '^/.*$', dest: '/index.html' },
  ],
}));

await import('../apps/api/src/env.ts');
if (!process.env.MIGRATION_DATABASE_URL) console.warn('\nNenhum banco conectado. As telas foram publicadas, mas a API só responde depois de conectar o banco em Storage e publicar de novo.\n');
else if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') console.log('Publicação de prévia: o banco não é alterado.');
else {
  run('npm', 'run', 'migrate');
  if (demo) run('npm', 'run', 'seed');
}
