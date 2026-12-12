import { idOf, type PerSide } from '../_lib/invitations';
import { openNewInvitation } from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/**
 * Leaf `redeem-church-invitation.decline.done`: confirming "Sim, recusar"
 * declines the invitation and its Ministry offer; the link no longer works.
 */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    act('open the join link from the e-mail', (context) =>
      openNewInvitation(context, invitations),
    ),
    act('press Recusar', ({ page }) =>
      page.getByRole('button', { name: 'Recusar' }).click(),
    ),
    act('confirm Sim, recusar', async ({ page }) => {
      await page.getByRole('button', { name: 'Sim, recusar' }).click();
      await page.getByText('Convite recusado').first().waitFor();
    }),
    act('open the join link again', async (context) => {
      await context.open(
        `/invitations/church/${idOf(invitations, context.side)}`,
      );
      await context.page
        .getByText('Este convite não está mais disponível')
        .waitFor();
    }),
  ],
});
