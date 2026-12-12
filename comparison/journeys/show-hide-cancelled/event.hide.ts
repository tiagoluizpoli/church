import { cancelEvent, chooseMenuItem, toastsGone } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle((context, { cycleId, casais }) =>
  cancelEvent(context, cycleId, casais.eventId),
);

/** Leaf `show-hide-cancelled.event.hide`: hide a visible cancelled Event. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    act('choose Ocultar evento cancelado', async ({ page }) => {
      await chooseMenuItem(
        page,
        'Encontro de casais',
        'Ocultar evento cancelado',
      );
      await page
        .getByRole('alertdialog')
        .or(page.getByRole('dialog'))
        .first()
        .waitFor();
    }),
    act('confirm Ocultar', async ({ page }) => {
      const dialog = page
        .getByRole('alertdialog')
        .or(page.getByRole('dialog'))
        .first();
      await dialog
        .getByRole('button', { name: 'Ocultar evento cancelado' })
        .click();
      await dialog.waitFor({ state: 'detached' });
      await page
        .getByText('Oculto')
        .filter({ visible: true })
        .first()
        .waitFor();
    }),
    toastsGone(),
  ],
});
