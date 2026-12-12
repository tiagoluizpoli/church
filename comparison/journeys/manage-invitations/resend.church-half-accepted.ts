import { waitForOutbox } from '../_lib/scheduling';
import { awayFromMinuteTurn, invite, openInvitations } from '../_shared/people';
import { signInByForm } from '../_shared/sign-in';
import type { Side } from '@/baseline';
import { act, defineJourney, signInAs, wait } from '@/journey';

const TULIO = 'tulio.moreira@igreja-colheita.test';
/** Each side creates its own invitation id. */
const invitationOf: Partial<Record<Side, string>> = {};

/**
 * Leaf `manage-invitations.resend.church-half-accepted`: Túlio, a Volunteer of Igreja
 * Colheita, accepts only the Church half of a Kids invitation; only Revogar is left.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: invite Túlio to Kids and keep the invitation's id.
    openInvitations(),
    // Túlio's row shows its expiry to the minute.
    wait('the clock is clear of the minute turn', () => awayFromMinuteTurn()),
    act('invite Túlio to Kids', async (context) => {
      const { page, side } = context;
      await invite(page, {
        email: TULIO,
        ministry: 'Kids',
        roles: ['Auxiliar'],
      });
      // The detail shows the e-mail's delivery state: capture it once sent.
      await waitForOutbox(context);
      await page
        .getByRole('link', { name: `Ver o convite para ${TULIO}` })
        .click();
      await page.waitForURL((url) =>
        url.pathname.includes('/invitations/ministry/'),
      );
      invitationOf[side] = new URL(page.url()).pathname.split('/').at(-1);
    }),
    act('Túlio accepts the Church half', async (context) => {
      await signInByForm(context, TULIO);
      await context.open(
        `/app/invitations/ministry/${invitationOf[context.side]}`,
      );
      await context.page.getByRole('button', { name: 'Aceitar' }).click();
      await context.page
        .getByText(/^Você é membro de /)
        .first()
        .waitFor();
    }),
    signInAs('church-owner'),
    openInvitations('open Convites as the admin again'),
    act('open Túlio’s ⋯ menu', ({ page }) =>
      page
        .getByRole('button', { name: `Ações do convite para ${TULIO}` })
        .click(),
    ),
  ],
});
