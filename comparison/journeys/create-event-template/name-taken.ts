import { fillTemplateBlock, templateDialog } from '../_planning/helpers';
import { newTemplate } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `create-event-template.name-taken`: the name "Culto de Quarta" is taken. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...newTemplate,
    act('fill a template named Culto de Quarta', async ({ page }) => {
      await templateDialog(page)
        .getByTestId('template-name-input')
        .fill('Culto de Quarta');
      await fillTemplateBlock(page, 0, {
        label: 'Encontro',
        startTime: '22:30',
        endTime: '23:30',
      });
    }),
    act('press Criar modelo', async ({ page }) => {
      await page.getByTestId('create-template-button').click();
      await page.getByTestId('template-name-error').waitFor();
    }),
  ],
});
