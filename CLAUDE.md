# EloVet: guia para continuar o desenvolvimento

Leia `PROGRESSO.md` antes de começar e atualize-o ao terminar cada entrega. Textos de interface, commits e documentação em português do Brasil.

## Estrutura
- `apps/api`: Hono + PostgreSQL com SQL direto. O Node executa o TypeScript sem compilar (importe com extensão `.ts`; sem `enum` nem parâmetros de construtor).
- `apps/clinica`, `apps/tutor`: React + Vite. `packages/ui`: cliente da API, formulários, componentes, tema, datas e dinheiro.
- O nome da plataforma fica em `packages/ui/src/brand.ts`, no `manifest.webmanifest` do tutor e nos ícones.

## Regras que não podem ser quebradas
1. **Isolamento por clínica.** Dados de clínica só são lidos por `inClinic(clinicId, fn, tutorUser?)`. Toda tabela nova com `clinic_id` precisa de RLS com a política `clinica`; se tiver `pet_id`, também da política restritiva `tutor`, e de FK composta `(clinic_id, x_id)`. `DATABASE_URL` nunca usa o dono do banco.
2. **Tutor vê só o publicado.** `records.internal_notes`, boletins internos e exames não liberados nunca saem em `/api/tutor`. Familiar não vê financeiro.
3. **Prontuário finalizado é imutável** (gatilho no banco). Correção é adendo.
4. **Dose e horário são decididos pelo banco**, não pela tela: `given_at is null` e a restrição `no_overlap`.
5. Migração aplicada não é editada. Crie `002_*.sql` e assim por diante.
6. IA, quando entrar, só gera rascunho que um veterinário revisa e aprova.

## Convenções
- Erros para o usuário: `throw new Fail(status, mensagem, campo)`. O `campo` igual ao `name` do input mostra a mensagem no lugar certo.
- Dinheiro em centavos inteiros. Datas sem hora em `AAAA-MM-DD`. Conversões sempre no fuso da clínica (`instant`, `isoDay`).
- Avisos recorrentes em `jobs.ts` com `dedupe`, para a rotina poder repetir sem duplicar.
