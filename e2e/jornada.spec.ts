import { expect, test, type Page } from '@playwright/test';

const PW = 'uma-senha-de-teste';
const dialog = (p: Page) => p.getByRole('dialog');
async function signup(p: Page, url: string, name: string, email: string) {
  await p.goto(url);
  await p.getByLabel('Nome').fill(name); await p.getByLabel('E-mail').fill(email); await p.getByLabel('Crie uma senha').fill(PW); await p.getByRole('checkbox').check();
  await p.getByRole('button', { name: 'Criar conta' }).click();
}
test('jornada completa entre clínica, tutora e familiar', async ({ browser }) => {
  const errors: string[] = [];
  const open = async (mobile: boolean) => { const c = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' } : { viewport: { width: 1360, height: 900 } }); const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); return p; };
  const vet = await open(false), tutor = await open(true), fam = await open(true);

  await test.step('clínica se cadastra, cadastra tutora e animal, e gera o convite', async () => {
    await vet.goto('/cadastrar');
    await vet.getByLabel('Nome da clínica').fill('Clínica Ipê'); await vet.getByLabel('Seu nome').fill('Olga Reis'); await vet.getByLabel('E-mail').fill('olga@teste.local'); await vet.getByLabel('Crie uma senha').fill('curta'); await vet.getByLabel('CRMV', { exact: true }).fill('SP 1'); await vet.getByRole('checkbox', { name: /Li e aceito/ }).check();
    await vet.getByRole('button', { name: 'Criar clínica' }).click();
    await expect(vet.getByText('Use uma senha com pelo menos 10 caracteres.')).toBeVisible();
    await vet.getByLabel('Crie uma senha').fill(PW); await vet.getByRole('button', { name: 'Criar clínica' }).click();
    await expect(vet.getByRole('heading', { name: 'Atendimentos de hoje' })).toBeVisible();
    await vet.getByRole('link', { name: 'Pacientes' }).click(); await vet.getByRole('button', { name: 'Cadastrar tutor' }).first().click();
    await dialog(vet).getByLabel('Nome completo').fill('Marina Lopes'); await dialog(vet).getByLabel('Telefone').fill('11 95555-0110'); await dialog(vet).getByRole('button', { name: 'Salvar e incluir animal' }).click();
    await dialog(vet).getByLabel('Nome do animal').fill('Luna'); await dialog(vet).getByRole('button', { name: 'Cadastrar animal' }).click();
    await expect(vet.getByRole('heading', { name: 'Luna', level: 1 })).toBeVisible();
    await vet.getByRole('button', { name: 'Convidar para o app' }).click();
  });
  await test.step('tutora aceita o convite e agenda pelo app', async () => {
    await signup(tutor, await dialog(vet).getByLabel('Link').inputValue(), 'Marina Lopes', 'marina@teste.local');
    await vet.getByRole('button', { name: 'Fechar' }).click();
    await tutor.getByRole('link', { name: 'Agendar' }).click(); await tutor.getByRole('button', { name: /^Consulta/ }).click();
    const days = tutor.getByRole('group', { name: 'Dia' }).getByRole('button'); const slot = tutor.locator('.slots button').first();
    await days.filter({ hasText: 'Seg' }).last().click();
    await slot.click(); await tutor.getByLabel('Motivo da visita').fill('Coceira no ouvido'); await tutor.getByRole('button', { name: 'Confirmar agendamento' }).click();
    await expect(tutor.getByText('Luna, Consulta com Olga Reis')).toBeVisible();
  });
  await test.step('agendamento vira pendência e a veterinária atende', async () => {
    await vet.getByRole('link', { name: 'Hoje' }).click();
    await expect(vet.getByText('Luna agendado pelo app')).toBeVisible(); await vet.getByRole('button', { name: 'Concluir' }).click(); await expect(vet.getByText('Tudo em dia')).toBeVisible();
    await vet.getByRole('link', { name: 'Pacientes' }).click(); await vet.getByRole('link', { name: /Luna/ }).click(); await vet.getByRole('button', { name: 'Novo atendimento' }).click();
    await vet.getByLabel('Queixa principal').fill('Coceira'); await vet.getByLabel('Peso (kg)').fill('12,4'); await expect(vet.getByText(/Rascunho salvo às/)).toBeVisible();
    await vet.getByRole('button', { name: 'Finalizar atendimento' }).click(); await expect(vet.getByText('Registre o diagnóstico ou a suspeita antes de finalizar.')).toBeVisible();
    await vet.getByLabel('Diagnóstico ou suspeita').fill('Otite externa'); await vet.getByLabel('Conduta').fill('Antibiótico'); await vet.getByLabel('Orientações ao tutor').fill('Evitar banho'); await vet.getByLabel('Nota interna').fill('Cliente ansiosa');
    await vet.getByRole('button', { name: 'Prescrever' }).click(); await dialog(vet).getByLabel('Medicamento e concentração').fill('Cefalexina 500 mg'); await dialog(vet).getByLabel('Dose', { exact: true }).fill('1 comprimido'); await dialog(vet).getByRole('button', { name: 'Emitir receita' }).click(); await expect(dialog(vet)).toBeHidden();
    await expect(vet.getByLabel('Diagnóstico ou suspeita')).toHaveValue('Otite externa');
    await vet.getByRole('button', { name: 'Finalizar atendimento' }).click(); await expect(vet.getByRole('heading', { name: 'Otite externa' })).toBeVisible();
    await vet.getByRole('button', { name: 'Orçamentos' }).click(); await vet.getByRole('button', { name: 'Novo orçamento' }).click(); await dialog(vet).getByLabel('Título').fill('Limpeza dentária'); await dialog(vet).getByLabel('Descrição').fill('Procedimento'); await dialog(vet).getByLabel('Valor unitário').fill('1.250,50'); await expect(dialog(vet).getByText('R$ 1.250,50')).toBeVisible(); await dialog(vet).getByRole('button', { name: 'Enviar ao tutor' }).click(); await expect(dialog(vet)).toBeHidden();
  });
  await test.step('tutora vê o resumo, sem a nota interna, e convida a família', async () => {
    await tutor.goto('/app/pets'); await tutor.getByRole('link', { name: /Luna/ }).click(); await expect(tutor.getByText('Evitar banho')).toBeVisible(); await expect(tutor.getByText('Cliente ansiosa')).toHaveCount(0);
    await tutor.getByRole('link', { name: 'Família' }).click(); await tutor.getByRole('button', { name: 'Convidar familiar' }).click();
    await signup(fam, await dialog(tutor).getByLabel('Link').inputValue(), 'Pedro Lopes', 'pedro@teste.local');
    await expect(fam.getByText('Próximas doses')).toBeVisible(); await expect(fam.getByText('Limpeza dentária')).toHaveCount(0);
  });
  await test.step('familiar dá o medicamento e a tutora não consegue duplicar', async () => {
    await tutor.goto('/app/cuidados'); const give = tutor.getByRole('button', { name: 'Dei agora' }).first(); await expect(give).toBeVisible();
    await fam.goto('/app/cuidados'); await fam.getByRole('button', { name: 'Dei agora' }).first().click(); await expect(fam.getByText(/Você deu às/)).toBeVisible();
    await give.click(); await expect(tutor.getByText(/Pedro Lopes já registrou esta dose/)).toBeVisible(); await expect(tutor.getByText(/Pedro Lopes deu às/)).toBeVisible();
  });
  await test.step('tutora aprova o orçamento e a clínica recebe', async () => {
    await tutor.goto('/app/financeiro'); await tutor.getByRole('button', { name: 'Aprovar' }).click(); await dialog(tutor).getByRole('button', { name: 'Aprovar orçamento' }).click(); await expect(tutor.getByText('Em aberto')).toBeVisible();
    await vet.getByRole('link', { name: 'Financeiro' }).click(); await vet.getByRole('button', { name: 'Receber', exact: true }).click(); await dialog(vet).getByRole('button', { name: 'Registrar pagamento' }).click(); await expect(vet.getByText('Nada a receber')).toBeVisible();
    await tutor.reload(); await expect(tutor.getByRole('heading', { name: 'Pagamentos' })).toBeVisible();
  });
  await test.step('marca da clínica muda o app e o passaporte abre sem login', async () => {
    await vet.getByRole('link', { name: 'Ajustes' }).click(); await vet.getByRole('button', { name: 'Ameixa' }).click(); await vet.getByRole('button', { name: 'Salvar' }).click(); await expect(vet.getByText('Dados da clínica salvos')).toBeVisible();
    await tutor.goto('/app/pets'); await expect.poll(() => tutor.evaluate(() => document.documentElement.style.getPropertyValue('--brand'))).toBe('#5a2f52');
    await tutor.getByRole('link', { name: /Luna/ }).click(); await tutor.getByRole('link', { name: 'Passaporte' }).click(); await tutor.getByRole('button', { name: 'Ativar passaporte' }).click(); await expect(tutor.getByRole('img', { name: 'QR Code do passaporte' })).toBeVisible();
    const pub = await open(true); await pub.goto(await tutor.getByLabel('Link').inputValue()); await expect(pub.getByRole('heading', { name: 'Encontrou Luna?' })).toBeVisible(); await expect(pub.getByText('Otite')).toHaveCount(0);
  });
  expect(errors).toEqual([]);
});
