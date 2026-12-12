import { openDecember, openNotServed, saveBlock, tickServes } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.opt-in.flagged`: no Usual setup for the block; saved with nobody needed. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDecember(),
    act('open a block the Ministry does not serve', ({ page }) =>
      openNotServed(page),
    ),
    act('tick Serve neste horário', ({ page }) => tickServes(page)),
    act('press Salvar', ({ page }) => saveBlock(page)),
  ],
});
