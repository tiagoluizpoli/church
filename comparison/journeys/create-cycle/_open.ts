import { act, navigate } from '@/journey';

/** Cycles, then the New cycle dialog ("Criar {mês}" or "Novo ciclo"). */
export const openNewCycle = [
  navigate('/app/cycles'),
  act('open the New cycle dialog', async ({ page }) => {
    await page.getByTestId('open-create-cycle-dialog-button').click();
    await page.getByRole('dialog').getByTestId('cycle-name-input').waitFor();
  }),
];
