import { cancelEvent, chooseMenuItem, toastsGone } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle((context, { cycleId, casais }) =>
  cancelEvent(context, cycleId, casais.eventId, true),
);

/** Leaf `show-hide-cancelled.event.show`: show a hidden cancelled Event again. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    act('choose Mostrar evento cancelado', async ({ page }) => {
      await chooseMenuItem(
        page,
        'Encontro de casais',
        'Mostrar evento cancelado',
      );
      await page
        .getByRole('alertdialog')
        .or(page.getByRole('dialog'))
        .first()
        .waitFor();
    }),
    act('confirm Mostrar', async ({ page }) => {
      const dialog = page
        .getByRole('alertdialog')
        .or(page.getByRole('dialog'))
        .first();
      await dialog
        .getByRole('button', { name: 'Mostrar evento cancelado' })
        .click();
      await dialog.waitFor({ state: 'detached' });
    }),
    toastsGone(),
  ],
});
