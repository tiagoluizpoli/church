import { fillTemplateBlock, templateDialog } from '../_planning/helpers';
import { newTemplate } from './_open';
import { act } from '@/journey';

/** A Sunday 10:00–11:00 template, which collides with the Sunday services. */
export const collidingTemplate = [
  ...newTemplate,
  act('fill a Sunday morning template', async ({ page }) => {
    await templateDialog(page)
      .getByTestId('template-name-input')
      .fill('Escola dominical');
    await fillTemplateBlock(page, 0, {
      label: 'Aula',
      startTime: '10:00',
      endTime: '11:00',
    });
  }),
  act('press Criar modelo', async ({ page }) => {
    await page.getByTestId('create-template-button').click();
    await page.getByTestId('template-collision-dialog').waitFor();
  }),
];
