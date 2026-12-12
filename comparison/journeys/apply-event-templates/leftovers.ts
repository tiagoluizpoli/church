import {
  applyTemplates,
  createTemplate,
  templateId,
  toastsGone,
} from '../_planning/helpers';
import { applyDialog, pressApply } from './_open';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `apply-event-templates.leftovers`: Culto de Quarta was applied, then
 * "Noite de oração" was made to win over it.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...applyDialog(async (context, cycleId) => {
      const quarta = await templateId(context, 'Culto de Quarta');
      await applyTemplates(context, cycleId, [quarta]);
      await createTemplate(context, {
        name: 'Noite de oração',
        weekdays: [3],
        blocks: [{ label: 'Oração', startTime: '20:00', endTime: '21:00' }],
        precedences: [{ otherTemplateId: quarta, answer: 'thisWins' }],
      });
    }),
    pressApply('leftovers'),
    toastsGone(),
    act('press Fechar', async ({ page }) => {
      await page.getByTestId('apply-leftovers-close').click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }),
  ],
});
