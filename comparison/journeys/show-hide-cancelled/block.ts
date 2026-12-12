import {
  cancelBlock,
  chooseMenuItem,
  expandEvent,
  toastsGone,
} from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle((context, { cycleId, conferencia }) =>
  cancelBlock(context, cycleId, conferencia, 0),
);

function toggle(action: string) {
  return [
    act(`choose ${action}`, async ({ page }) => {
      await chooseMenuItem(page, 'Abertura', action);
      await page
        .getByRole('alertdialog')
        .or(page.getByRole('dialog'))
        .first()
        .waitFor();
    }),
    act(`confirm ${action}`, async ({ page }) => {
      const dialog = page
        .getByRole('alertdialog')
        .or(page.getByRole('dialog'))
        .first();
      await dialog.getByRole('button', { name: action }).click();
      await dialog.waitFor({ state: 'detached' });
    }),
    toastsGone(`the toasts after ${action} close`),
  ];
}

/** Leaf `show-hide-cancelled.block`: hide a cancelled block, then show it again. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    act('expand Conferência', ({ page }) => expandEvent(page, 'Conferência')),
    ...toggle('Ocultar horário cancelado'),
    ...toggle('Mostrar horário cancelado'),
  ],
});
