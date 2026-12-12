import { act, defineJourney } from '@/journey';

/** Leaf `answer-availability.detail.not-found`: a request id that does not exist. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('open a request that does not exist', async ({ open, page }) => {
      await open('/app/availability/00000000-0000-4000-8000-000000000000');
      await page.getByText('Não encontramos o que você pediu.').waitFor();
    }),
    act('press Voltar para Disponibilidade', async ({ page }) => {
      await page
        .getByRole('link', { name: 'Voltar para Disponibilidade' })
        .click();
      await page.waitForURL((url) => url.pathname === '/app/availability');
      await page
        .getByText('Carregando consultas de disponibilidade…')
        .waitFor({ state: 'detached' });
    }),
  ],
});
