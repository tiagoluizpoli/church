import {
  fillHeadcounts,
  openDecember,
  openServed,
  saveBlock,
  setTime,
} from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.edit.manual-split`: two Shifts with their own times and labels. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDecember(),
    act('open the first served block', ({ page }) => openServed(page)),
    act('choose Turnos com horários definidos', async ({ page }) => {
      await page
        .getByRole('radio', { name: 'Turnos com horários definidos' })
        .click();
      await page.getByRole('button', { name: 'Adicionar Turno' }).waitFor();
    }),
    act('end the first Shift at 11:30 and label it', async ({ page }) => {
      await setTime(page, 'Fim do Turno 1', '11', '30');
      await page
        .getByRole('textbox', { name: 'Rótulo do Turno 1' })
        .fill('Recepção das crianças');
    }),
    act('add a second Shift to the end, labelled', async ({ page }) => {
      await page.getByRole('button', { name: 'Adicionar Turno' }).click();
      await setTime(page, 'Início do Turno 2', '11', '30');
      await setTime(page, 'Fim do Turno 2', '12', '30');
      await page
        .getByRole('textbox', { name: 'Rótulo do Turno 2' })
        .fill('Culto');
    }),
    act('set two people everywhere', ({ page }) => fillHeadcounts(page, '2')),
    act('press Salvar', ({ page }) => saveBlock(page)),
  ],
});
