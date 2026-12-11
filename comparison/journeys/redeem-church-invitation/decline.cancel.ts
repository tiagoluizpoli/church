import type { PerSide } from '../_lib/invitations';
import { openNewInvitation } from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/** Leaf `redeem-church-invitation.decline.cancel`: "Recusar", then cancel. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    act('open the join link from the e-mail', (context) =>
      openNewInvitation(context, invitations),
    ),
    act('press Recusar', ({ page }) =>
      page.getByRole('button', { name: 'Recusar' }).click(),
    ),
    act('cancel', async ({ page }) => {
      await page.getByRole('button', { name: 'Cancelar' }).click();
      await page
        .getByRole('button', { name: 'Sim, recusar' })
        .waitFor({ state: 'detached' });
    }),
  ],
});
