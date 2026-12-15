import { blockTimes, openDecember, openServed, setTime } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.edit.invalid-split`: 99 equal Shifts, then overlapping own times. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDecember(),
    act('open the first served block', ({ page }) => openServed(page)),
    act('ask for 99 equal Shifts', async ({ page }) => {
      await page.getByRole('radio', { name: 'Turnos iguais' }).click();
      await page
        .getByRole('spinbutton', { name: 'Número de Turnos' })
        .fill('99');
      await page.getByText(/Informe um número inteiro de 1 a/).waitFor();
    }),
    act('add an overlapping Shift of its own times', async ({ page }) => {
      await page
        .getByRole('radio', { name: 'Turnos com horários definidos' })
        .click();
      await page.getByRole('button', { name: 'Adicionar Turno' }).click();
      const { middle, end } = await blockTimes(page);
      await setTime(page, 'Início do Turno 2', ...middle);
      await setTime(page, 'Fim do Turno 2', ...end);
      await page
        .getByText('Este Turno deve começar depois que o anterior terminar.')
        .filter({ visible: true })
        .waitFor();
    }),
  ],
});
