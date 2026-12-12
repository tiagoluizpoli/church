import { fillTemplateBlock, templateDialog } from '../_planning/helpers';
import { newTemplate } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `create-event-template.duplicate-block-names`: two blocks named "Culto". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...newTemplate,
    act('fill the first block', async ({ page }) => {
      await templateDialog(page)
        .getByTestId('template-name-input')
        .fill('Encontro');
      await fillTemplateBlock(page, 0, {
        label: 'Culto',
        startTime: '22:00',
        endTime: '22:30',
      });
    }),
    act('add a second block with the same name', ({ page }) =>
      fillTemplateBlock(page, 1, {
        label: 'Culto',
        startTime: '22:30',
        endTime: '23:00',
      }),
    ),
  ],
});
