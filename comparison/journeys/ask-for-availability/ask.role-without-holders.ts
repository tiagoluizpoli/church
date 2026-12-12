import { ministryId } from '../_lib/schedules';
import { openServed, saveBlock } from '../prepare-schedule/_editor';
import { confirmAsk, openAsk, openDecember } from './_ask';
import { act, defineJourney } from '@/journey';

/** Leaf `ask-for-availability.ask.role-without-holders`: a needed Role nobody holds; asked anyway. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('give Kids a Role nobody holds', async (context) => {
      const id = await ministryId(context, 'Kids');
      await context.api({
        method: 'POST',
        path: `/api/v1/ministries/${id}/roles`,
        body: { name: 'Fotógrafo' },
      });
    }),
    ...openDecember(),
    act('need one Fotógrafo in Kids on a block', async ({ page }) => {
      await openServed(page);
      await page
        .getByRole('spinbutton', { name: /^Fotógrafo em Kids/ })
        .first()
        .fill('1');
      await saveBlock(page);
    }),
    act('open Pedir disponibilidade', async ({ page }) => {
      await openAsk(page);
      await page.getByText(/^Ninguém tem a Função Fotógrafo/).waitFor();
    }),
    act('ask anyway', (context) => confirmAsk(context)),
  ],
});
