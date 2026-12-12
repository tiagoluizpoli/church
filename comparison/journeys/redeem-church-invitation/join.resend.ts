import type { PerSide } from '../_lib/invitations';
import { openNewInvitation, sendCode } from './_setup';
import { act, defineJourney, wait } from '@/journey';

const invitations: PerSide = {};

/**
 * Leaf `redeem-church-invitation.join.resend`: the link counts down
 * ("Reenviar em Ns", masked in captures), then "Enviar um novo código"
 * sends another code.
 */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    act('open the join link from the e-mail', (context) =>
      openNewInvitation(context, invitations),
    ),
    act('press Enviar código', sendCode),
    wait('the countdown ends', ({ page }) =>
      page
        .getByRole('button', { name: 'Enviar um novo código' })
        .waitFor({ timeout: 90_000 }),
    ),
    act('press Enviar um novo código', async ({ page }) => {
      await page.getByRole('button', { name: 'Enviar um novo código' }).click();
      await page.getByRole('button', { name: /^Reenviar em/ }).waitFor();
    }),
  ],
});
