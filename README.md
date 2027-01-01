# EloVet (nome provisório)

Plataforma veterinária para várias clínicas: painel da clínica (`/`) e aplicativo do tutor (`/app`), sobre a mesma API e o mesmo banco.

## Rodar

Requer Node 22.18 ou mais novo e PostgreSQL 15 ou mais novo.

```sh
npm install
cp .env.example .env        # no Windows: copy .env.example .env
npm run db:local            # Linux com PostgreSQL instalado. Em outros sistemas, use o passo abaixo
npm run migrate
npm run seed                # opcional: dados de demonstração, só em banco vazio
npm run build && npm start  # http://localhost:4000 e http://localhost:4000/app
```

**Windows, macOS ou Docker:** crie um banco vazio e aponte `MIGRATION_DATABASE_URL` para o dono dele. Exemplo:
`docker run -d --name elovet-db -p 54329:5432 -e POSTGRES_USER=elovet_owner -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=elovet postgres:17`.
Esse exemplo aceita conexões sem senha e serve só para desenvolvimento. O `npm run migrate` cria o papel restrito de `DATABASE_URL`.

Desenvolvimento com recarga: `npm run dev:api`, `npm run dev:clinica` (porta 5173) e `npm run dev:tutor` (porta 5174, em `/app/`).

## Testar

```sh
npm run typecheck
npm test            # API e isolamento entre clínicas, no banco elovet_test
npm run build && npm run test:e2e   # jornada no navegador, no banco elovet_e2e
```

O e2e usa o Chromium do Playwright (`npx playwright install chromium`) ou o de `CHROMIUM_PATH`.

Veja [PROGRESSO.md](PROGRESSO.md) para o estado atual e [CLAUDE.md](CLAUDE.md) para as regras do código.
