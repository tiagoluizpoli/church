import { listedMinistryId } from '../_people';
import { perSide, seededCycle, setup } from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

const ids = perSide<{ kids: string; cycle: string }>();

/** Leaf `event-groups.back-to-export`: from a Schedule's export, then back to it. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    setup('find Kids and the upcoming Cycle', ids, async (context) => ({
      kids: await listedMinistryId(context.api, 'Kids'),
      cycle: await seededCycle(context, 'sent'),
    })),
    act('open the tab from the export', async ({ open, page, side }) => {
      const { kids, cycle } = ids.get(side);
      await open(`/app/ministries/${kids}/event-groups?cycleId=${cycle}`);
      await page
        .getByRole('link', { name: '← Voltar à escala e exportar' })
        .waitFor();
    }),
    act('press Voltar à escala e exportar', async ({ page }) => {
      await page
        .getByRole('link', { name: '← Voltar à escala e exportar' })
        .click();
      await page.waitForURL((url) => url.pathname.endsWith('/assign'));
      await page.getByRole('dialog').waitFor();
    }),
  ],
});
