import type { Page } from '@playwright/test';
import { OPEN_CYCLE } from '@/app-calls';
import { act, defineJourney, navigate } from '@/journey';

/** Creates the next suggested Cycle, applies every template and sends it. */
async function planNextMonth(page: Page) {
  await page.getByRole('button', { name: /^(Criar |Novo ciclo$)/ }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Criar ciclo' })
    .click();
  await page.waitForURL((url) =>
    /\/app\/cycles\/[0-9a-f-]{36}/.test(url.pathname),
  );
  await page.getByRole('button', { name: 'Aplicar modelo' }).click();
  await page
    .getByRole('button', { name: 'Aplicar modelos selecionados' })
    .click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: OPEN_CYCLE.button }).click();
  const send = page.getByRole('alertdialog', {
    name: OPEN_CYCLE.dialog,
  });
  await send.getByRole('button', { name: OPEN_CYCLE.confirm }).click();
  await page.getByText(OPEN_CYCLE.toast).first().waitFor();
}

/** Leaf `public-church-profile.events.load-more`: over 20 public Events, “Carregar mais”. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: three more months planned and sent, so more than 20 public Events are coming.
    act('plan and send the next three Cycles', async ({ open, page }) => {
      for (let month = 0; month < 3; month += 1) {
        await open('/app/cycles');
        await planNextMonth(page);
      }
    }),
    navigate('/igreja-semente', 'open Igreja Semente’s page'),
    act('press Carregar mais', async ({ page }) => {
      const more = page.getByRole('button', { name: 'Carregar mais' });
      const events = page
        .getByRole('region', { name: 'Próximos eventos' })
        .getByRole('heading', { level: 3 });
      const before = await events.count();
      await more.click();
      for (let tries = 0; (await events.count()) <= before; tries += 1) {
        if (tries > 75) throw new Error('Carregar mais brought no Event');
        await page.waitForTimeout(200);
      }
    }),
  ],
});
