import { openAnswers, openKids } from './_ask';
import { act, defineJourney } from '@/journey';

/** Leaf `ask-for-availability.deadline.change`: set a Deadline a week out, then clear it. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openKids('Fevereiro 2027', 'assign'),
    act('press Ver respostas', ({ page }) => openAnswers(page)),
    act('press Editar prazo', async ({ page }) => {
      await page.getByRole('button', { name: 'Editar prazo' }).click();
      await page.getByText('Alterar o prazo não envia notificações.').waitFor();
    }),
    act('pick the seventh day from today', async ({ page }) => {
      await page.getByRole('button', { name: 'Prazo', exact: true }).click();
      await page
        .getByRole('grid')
        .locator('button:not([disabled])')
        .nth(7)
        .click();
      await page.getByRole('button', { name: 'Limpar data' }).waitFor();
      await page.waitForLoadState('networkidle');
    }),
    act('clear the Deadline', async ({ page }) => {
      await page.getByRole('button', { name: 'Limpar data' }).click();
      await page
        .getByRole('button', { name: 'Limpar data' })
        .waitFor({ state: 'detached' });
      await page.waitForLoadState('networkidle');
    }),
  ],
});
