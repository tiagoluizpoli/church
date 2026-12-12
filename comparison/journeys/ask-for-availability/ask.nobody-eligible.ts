import { ministryId } from '../_lib/schedules';
import {
  fillHeadcounts,
  openRow,
  saveBlock,
  tickServes,
} from '../prepare-schedule/_editor';
import { openAsk, openDecember } from './_ask';
import { act, defineJourney } from '@/journey';

/** Leaf `ask-for-availability.ask.nobody-eligible`: Recepção has a Sector, a served block and nobody. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    act('give Recepção a Sector', async (context) => {
      const id = await ministryId(context, 'Recepção');
      await context.api({
        method: 'POST',
        path: `/api/v1/ministries/${id}/sectors/`,
        body: { name: 'Entrada' },
      });
    }),
    ...openDecember({ persona: 'church-admin', ministry: 'Recepção' }),
    act('serve a block with one Recepcionista', async ({ page }) => {
      await openRow(page, 'Não atende');
      await tickServes(page);
      await fillHeadcounts(page, '1');
      await saveBlock(page);
    }),
    act('open Pedir disponibilidade', async ({ page }) => {
      await openAsk(page);
      await page
        .getByText(
          'Nenhum Voluntário tem as Funções necessárias para estes Turnos.',
        )
        .waitFor();
    }),
  ],
});
