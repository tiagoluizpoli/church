import {
  api,
  COLHEITA_ADMIN,
  createCycle,
  DRAFT,
  day,
  shown,
  signInWithForm,
} from '../_planning/helpers';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-cycles.default.only-past`: only a closed Cycle, then "Ver encerrados". */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/login', 'open sign-in'),
    act('sign in as the Igreja Colheita admin', ({ page }) =>
      signInWithForm(page, COLHEITA_ADMIN),
    ),
    // New Cycles must not be over, but a Draft can be moved into the past.
    act('create a Cycle and move it into the past', async (context) => {
      const id = await createCycle(context, DRAFT);
      await api(context, 'PATCH', `/api/v1/admin/cycles/${id}`, {
        name: 'Ciclo antigo',
        startDate: day(-90),
        endDate: day(-80),
      });
    }),
    act('open Cycles', async ({ open, page }) => {
      await open('/app/cycles');
      await shown(page, 'Só um ciclo encerrado corresponde a estes filtros.');
    }),
    act('press Ver encerrados', async ({ page }) => {
      await page.getByRole('button', { name: 'Ver encerrados' }).click();
      await page.waitForURL(
        (url) => url.searchParams.get('status')?.includes('past') === true,
      );
      await shown(page, 'Ciclo antigo');
    }),
  ],
});
