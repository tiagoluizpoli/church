import {
  fillHeadcounts,
  openHorarios,
  openNotServed,
  saveBlock,
  tickServes,
} from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.edit.after-ask`: Fevereiro 2027 was asked; a block's Shifts change. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openHorarios('Kids', 'Fevereiro 2027'),
    act('open a block the Ministry does not serve', ({ page }) =>
      openNotServed(page),
    ),
    act('serve it with one person in each place', async ({ page }) => {
      await tickServes(page);
      await fillHeadcounts(page, '1');
    }),
    act('press Salvar', async ({ page }) => {
      await saveBlock(page);
      await page
        .getByText('As respostas dadas antes desta alteração não a abrangem')
        .filter({ visible: true })
        .first()
        .waitFor();
    }),
  ],
});
