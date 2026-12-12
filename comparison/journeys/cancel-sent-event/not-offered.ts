import { cancelEvent, openRowMenu } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle((context, { cycleId, casais }) =>
  cancelEvent(context, cycleId, casais.eventId),
);

/** Leaf `cancel-sent-event.not-offered`: a running and a cancelled Event offer no cancel. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    act('open the running Event menu', ({ page }) =>
      openRowMenu(page, 'Dia de oração'),
    ),
    act('open the cancelled Event menu', async ({ page }) => {
      await page.keyboard.press('Escape');
      await page.getByRole('menu').waitFor({ state: 'detached' });
      await openRowMenu(page, 'Encontro de casais');
    }),
  ],
});
