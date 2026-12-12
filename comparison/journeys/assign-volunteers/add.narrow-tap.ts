import { openBoard } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.add.narrow-tap`: on a phone, tapping a Role opens its list of people. */
export default defineJourney({
  persona: 'leader',
  viewport: 'phone',
  steps: [
    act('open the asking board', (ctx) => openBoard(ctx, { cycle: 'asking' })),
    act('tap the first Auxiliar place', async ({ page }) => {
      await page
        .getByRole('button', {
          name: 'Mostrar primeiro os voluntários para Auxiliar',
        })
        .first()
        .click();
      await page
        .getByRole('textbox', { name: 'Buscar voluntários', exact: true })
        .waitFor();
    }),
  ],
});
