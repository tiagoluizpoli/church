import { idOf, type PerSide } from '../_lib/invitations';
import { inviteLucia } from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/** Leaf `review-church-invitation.decline.cancel`: "Recusar", then cancel. */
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
    act('cancel', async ({ page }) => {
      await page.getByRole('button', { name: 'Cancelar' }).click();
      await page
        .getByRole('button', { name: 'Sim, recusar' })
        .waitFor({ state: 'detached' });
    }),
  ],
});
