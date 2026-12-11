import { idOf, type PerSide } from '../_lib/invitations';
import { inviteLucia } from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/** Leaf `review-church-invitation.already-accepted`: reopening an accepted invitation. */
export default defineJourney({
  persona: 'no-church',
  steps: [
    act('an admin invites Lúcia', (context) =>
      inviteLucia(context, invitations),
    ),
    act('open the invitation and accept it', async (context) => {
      await context.open(
        `/app/invitations/church/${idOf(invitations, context.side)}/review`,
      );
      await context.page.getByRole('button', { name: 'Aceitar' }).click();
      await context.page.waitForURL(
        (url) => !url.pathname.includes('/invitations/'),
      );
    }),
    act('open the invitation again', async (context) => {
      await context.open(
        `/app/invitations/church/${idOf(invitations, context.side)}/review`,
      );
      await context.page.getByText('Você já aceitou este convite').waitFor();
    }),
    act('press Ir para o início', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Ir para o início' })
        .or(page.getByRole('link', { name: 'Ir para o início' }))
        .click();
      await page.waitForURL((url) => url.pathname === '/app');
    }),
  ],
});
