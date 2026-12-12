import { chooseMenuItem, toastsGone } from '../_planning/helpers';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `template-precedences.changed`: Santa Ceia and Culto de Domingo now "Manter os dois". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/event-templates'),
    act('choose Prioridades on Santa Ceia', async ({ page }) => {
      await chooseMenuItem(page, 'Santa Ceia (1º Domingo)', 'Prioridades');
      await page.getByTestId('template-precedence-row').first().waitFor();
    }),
    act('choose Manter os dois', async ({ page }) => {
      await page
        .getByTestId('template-precedence-row')
        .first()
        .getByRole('radio', { name: 'Manter os dois' })
        .click();
      await page.getByText('Prioridade atualizada').first().waitFor();
    }),
    toastsGone(),
  ],
});
