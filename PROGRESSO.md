# Progresso

Especificação: mensagem inicial do projeto. O arquivo `Prompt-Claude-Code-Veterinaria.md` ainda não foi recebido. Quando chegar, compare-o com este registro e ajuste as etapas.

## Etapa 1: integração entre clínica e tutor (concluída em 01/01/2027)

| Área | Clínica | Tutor |
|---|---|---|
| Acesso | Cadastro da clínica, equipe por convite, quatro funções | Convite da clínica ou cadastro por link, familiares por convite |
| Agenda | Dia por profissional, encaixe, remarcação, lista de espera | Agendar, confirmar, cancelar, entrar na lista, aceitar vaga |
| Prontuário | Rascunho automático, finalização, adendo, nota interna | Resumo, orientações e detalhes |
| Cuidados | Receita, suspensão, adesão às doses, perguntas pós-consulta | Doses do dia sem duplicidade, respostas, peso em casa |
| Vacinas e exames | Lote, reforço, laudo em PDF ou imagem, liberação | Carteirinha, resultados |
| Internação | Leito, boletim público ou interno, alta | Boletins e orientações |
| Financeiro | Orçamento, cobrança, recebimento, atraso | Aprovar, recusar, histórico |
| Marca e dados | Logotipo, cor, horários, serviços | Passaporte com QR Code, exportação, pedidos LGPD |

Recuperação de vaga: um cancelamento oferece o horário ao primeiro da fila que caiba nele; recusa ou prazo vencido passa ao próximo.

## Limites conhecidos
- Lembretes aparecem dentro do app. Ainda não há notificação push nem envio automático por WhatsApp; os botões de WhatsApp abrem a conversa com o texto pronto.
- O app do tutor é instalável pelo navegador (PWA). Falta empacotar para Play Store e App Store. A API já aceita token para isso (`VITE_API_URL`).
- Recuperação de senha precisa de `SMTP_URL`. Sem isso, o e-mail vai para `.data/emails`.
- Receitas não têm assinatura digital ICP-Brasil nem geração de PDF.
- Arquivos ficam no PostgreSQL (até 8 MB). Trocar por armazenamento de objetos antes de ganhar volume.
- Um animal atendido em duas clínicas aparece como dois cadastros independentes.
- O campo `plan` existe, mas nada é limitado por plano.
- Os termos de uso são provisórios.
- Atrás de um proxy, defina `TRUST_PROXY=1`; sem isso, o limite de tentativas por IP vale para todos juntos.

## Próximas etapas
2. **Alcance:** push, WhatsApp oficial, e-mail, apps Android e iPhone, publicação com HTTPS e cópias de segurança.
3. **Gestão:** despesas, comissões, caixa, estoque e compras, relatórios, escalas.
4. **Clínica avançada:** cirurgias, mapa de leitos, modelos de documentos em PDF com assinatura, protocolos de vacina.
5. **IA no prontuário:** organização, resumo, comparação e pendências documentais, sempre com aprovação do veterinário.
6. **Comercial:** planos Essencial, Profissional e Hospitalar, cobrança das clínicas, painel da plataforma.

## Antes da operação comercial
- Revisão jurídica: LGPD, termos, contrato entre plataforma e clínica, prazos de guarda.
- Revisão por médico-veterinário: Resolução CFMV 1.321/2020, alterada pela 1.653/2025. Já considerados: identificação com CRMV, data e hora por registro, laudos anexados e aviso do prazo de 5 dias úteis para cópia do prontuário. A conferência completa dos campos obrigatórios ainda não foi feita.
- Pesquisa da marca EloVet no INPI.
