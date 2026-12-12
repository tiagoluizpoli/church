import { fillTemplateBlock, templateDialog } from '../_planning/helpers';
import { newTemplate } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `create-event-template.equal-times`: a block that starts and ends at 19:00. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...newTemplate,
    act('fill a block with equal times', async ({ page }) => {
      await templateDialog(page)
        .getByTestId('template-name-input')
        .fill('Encontro');
      await fillTemplateBlock(page, 0, {
        label: 'Encontro',
        startTime: '19:00',
        endTime: '19:00',
      });
    }),
  ],
});
