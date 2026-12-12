import { openBoard, place } from '../_schedules';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `assign-volunteers.add.double-booked-blocked`: someone serving Projeção at that time is greyed out. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act("place Bruno Dias on Projeção's first Wednesday", (ctx) =>
      place(ctx, {
        ministry: 'Projeção',
        cycle: 'asking',
        role: 'Operador de Projeção',
        sector: 'Templo',
        name: 'Bruno Dias',
      }),
    ),
    signInAs('leader'),
    act("open Kids' asking board", (ctx) =>
      openBoard(ctx, { cycle: 'asking' }),
    ),
    act('focus the first Maternal Auxiliar place', async ({ page }) => {
      await page
        .getByRole('group', { name: 'Maternal' })
        .first()
        .getByRole('button', {
          name: 'Mostrar primeiro os voluntários para Auxiliar',
        })
        .click();
      await page.getByText('Melhores para esta função').waitFor();
    }),
    act('look Bruno Dias up in the list', async ({ page }) => {
      // The list draws only the cards in view: Bruno, greyed out, sits far down.
      await page
        .getByRole('textbox', { name: 'Buscar voluntários por nome' })
        .fill('Bruno Dias');
      await page
        .getByText(/Já está servindo em Projeção/)
        .first()
        .waitFor();
    }),
    act('open the place list', async ({ page }) => {
      await page
        .getByRole('group', { name: 'Maternal' })
        .first()
        .getByRole('button', { name: 'Adicionar' })
        .first()
        .click();
      await page
        .getByRole('textbox', { name: 'Buscar voluntários', exact: true })
        .fill('Bruno Dias');
    }),
  ],
});
