import { act, defineJourney, navigate, wait } from '@/journey';

/** Leaf `create-ministry.created`: a Church admin creates a Ministry and lands on Estrutura. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/ministries'),
    act('press Novo ministério', ({ page }) =>
      page.getByRole('button', { name: 'Novo ministério' }).click(),
    ),
    act('type a name', ({ page }) =>
      page.getByRole('dialog').getByRole('textbox').fill('Louvor'),
    ),
    act('press Criar ministério', async ({ page }) => {
      await page.getByRole('button', { name: 'Criar ministério' }).click();
      await page.getByText('Ministério criado').first().waitFor();
    }),
    // The toast closes on a timer: capture the Ministry without it.
    wait('the toast closes', ({ page }) =>
      page
        .getByText('Ministério criado')
        .first()
        .waitFor({ state: 'detached' }),
    ),
  ],
});
