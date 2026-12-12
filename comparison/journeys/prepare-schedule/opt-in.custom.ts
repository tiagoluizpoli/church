import {
  fillHeadcounts,
  openDecember,
  openNotServed,
  saveBlock,
  tickServes,
} from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.opt-in.custom`: two equal Shifts with people set, then saved. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDecember(),
    act('open a block the Ministry does not serve', ({ page }) =>
      openNotServed(page),
    ),
    act('tick Serve neste horário', ({ page }) => tickServes(page)),
    act('split into two equal Shifts', async ({ page }) => {
      await page.getByRole('radio', { name: 'Turnos iguais' }).click();
      await page
        .getByRole('spinbutton', { name: 'Número de Turnos' })
        .waitFor();
    }),
    act('set two people everywhere', ({ page }) => fillHeadcounts(page, '2')),
    act('press Salvar', ({ page }) => saveBlock(page)),
  ],
});
