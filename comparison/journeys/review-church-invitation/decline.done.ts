import { idOf, type PerSide } from '../_lib/invitations';
import { inviteLucia } from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/** Leaf `review-church-invitation.decline.done`: "Sim, recusar" declines for good. */
export default defineJourney({
  persona: 'no-church',
  steps: [
    act('an admin invites Lúcia', (context) =>
      inviteLucia(context, invitations),
    ),
    act('open the invitation', async (context) => {
      await context.open(
        `/app/invitations/church/${idOf(invitations, context.side)}/review`,
      );
      await context.page.getByRole('button', { name: 'Aceitar' }).waitFor();
    }),
    act('press Recusar', ({ page }) =>
      page.getByRole('button', { name: 'Recusar' }).click(),
    ),
    act('confirm Sim, recusar', async ({ page }) => {
      await page.getByRole('button', { name: 'Sim, recusar' }).click();
      await page.getByText('Convite recusado').first().waitFor();
    }),
  ],
});
