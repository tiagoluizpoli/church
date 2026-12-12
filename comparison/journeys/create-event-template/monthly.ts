import {
  fillTemplateBlock,
  templateDialog,
  toastsGone,
} from '../_planning/helpers';
import { newTemplate } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `create-event-template.monthly`: a template that repeats "Todo mês". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...newTemplate,
    act('name it and choose Todo mês', async ({ page }) => {
      const dialog = templateDialog(page);
      await dialog.getByTestId('template-name-input').fill('Reunião mensal');
      await dialog.getByTestId('template-recurrence-kind').click();
      await page.getByTestId('template-recurrence-kind-monthly').click();
    }),
    act('fill the block', ({ page }) =>
      fillTemplateBlock(page, 0, {
        label: 'Reunião',
        startTime: '22:30',
        endTime: '23:30',
      }),
    ),
    act('press Criar modelo', async ({ page }) => {
      await page.getByTestId('create-template-button').click();
      await page.waitForURL((url) => url.pathname.endsWith('/event-templates'));
      await templateDialog(page).waitFor({ state: 'detached' });
    }),
    toastsGone(),
  ],
});
