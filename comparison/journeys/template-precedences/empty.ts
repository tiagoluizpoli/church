import { chooseMenuItem } from '../_planning/helpers';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `template-precedences.empty`: Culto de Quarta has no Precedence. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/event-templates'),
    act('choose Prioridades on Culto de Quarta', async ({ page }) => {
      await chooseMenuItem(page, 'Culto de Quarta', 'Prioridades');
      await page.getByTestId('template-precedences-empty').waitFor();
    }),
  ],
});
