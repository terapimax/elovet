# EloVet (nome provisório)

Plataforma veterinária para várias clínicas: painel da clínica (`/`) e aplicativo do tutor (`/app`), sobre a mesma API e o mesmo banco.

## Telas

Dados de demonstração.

### Painel da clínica

| Hoje | Agenda |
|---|---|
| <img src="docs/telas/painel-hoje.png" alt="Atendimentos e pendências do dia" width="430"> | <img src="docs/telas/painel-agenda.png" alt="Agenda por profissional" width="430"> |
| **Pacientes e tutores** | **Prontuário** |
| <img src="docs/telas/painel-pacientes.png" alt="Lista de tutores e animais" width="430"> | <img src="docs/telas/painel-prontuario.png" alt="Prontuário da paciente Luna" width="430"> |
| **Internação** | **Marca da clínica** |
| <img src="docs/telas/painel-internacao.png" alt="Paciente internado e boletim" width="430"> | <img src="docs/telas/painel-marca.png" alt="Ajustes de logotipo e cor" width="430"> |

### Aplicativo do tutor

| Início | Cuidados | Orçamento |
|---|---|---|
| <img src="docs/telas/app-inicio.png" alt="Início com pergunta pós-consulta" width="260"> | <img src="docs/telas/app-cuidados.png" alt="Doses do dia" width="260"> | <img src="docs/telas/app-orcamento.png" alt="Orçamento para aprovar" width="260"> |
| **Vacinas** | **Peso** | **Passaporte** |
| <img src="docs/telas/app-vacinas.png" alt="Carteira de vacinação" width="260"> | <img src="docs/telas/app-peso.png" alt="Gráfico de peso" width="260"> | <img src="docs/telas/app-passaporte.png" alt="Passaporte com QR Code" width="260"> |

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

## Publicar na Vercel

O `vercel.json` já define tudo: as telas vão para a CDN e a API vira uma função em São Paulo (`scripts/vercel-build.mjs`).

1. Importe o repositório com **Application Preset: Other** e **Root Directory: ./**.
2. Em **Environment Variables**, crie `DEMO_PASSWORD` (10 caracteres ou mais) se quiser os dados de demonstração. Não use a senha local, que é pública.
3. Publique. Depois, em **Storage**, crie um banco **Neon** na região de São Paulo e conecte ao projeto.
4. Em **Deployments**, use **Redeploy** na publicação mais recente. Ela cria as tabelas, o papel restrito e a demonstração.

Sem banco conectado, a publicação vira uma demonstração com dados fictícios e sem login.

Só publicações de produção alteram o banco. Opcional: `SMTP_URL` e `MAIL_FROM` para a recuperação de senha.

## Testar

```sh
npm run typecheck
npm test            # API e isolamento entre clínicas, no banco elovet_test
npm run build && npm run test:e2e   # jornada no navegador, no banco elovet_e2e
```

O e2e usa o Chromium do Playwright (`npx playwright install chromium`) ou o de `CHROMIUM_PATH`.

Veja [PROGRESSO.md](PROGRESSO.md) para o estado atual e [CLAUDE.md](CLAUDE.md) para as regras do código.
