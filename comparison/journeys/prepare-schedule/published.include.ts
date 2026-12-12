import {
  fillHeadcounts,
  openHorarios,
  openNotServed,
  saveBlock,
  tickServes,
} from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.published.include`: Janeiro 2027 is published; a block is still included. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openHorarios('Kids', 'Janeiro 2027'),
    act('open a block the Ministry does not serve', ({ page }) =>
      openNotServed(page),
    ),
    act('serve it with one person in each place', async ({ page }) => {
      await tickServes(page);
      await fillHeadcounts(page, '1');
    }),
    act('press Salvar', ({ page }) => saveBlock(page)),
  ],
});
