import { emailOf, signOutQuietly } from '../_lib/access';
import {
  idOf,
  inviteAdmin,
  type PerSide,
  verificationCode,
} from '../_lib/invitations';
import { fillJoinForm, sendCode } from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/**
 * Leaf `redeem-church-invitation.join.email-registered`: the invited address
 * (Lúcia's) already has a login; the join page says so and offers sign-in.
 */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    act('open the join link from the e-mail', async (context) => {
      await context.signIn('church-owner');
      invitations[context.side] = await inviteAdmin(
        context,
        emailOf('no-church'),
      );
      await signOutQuietly(context);
      await context.open(
        `/invitations/church/${idOf(invitations, context.side)}`,
      );
      await context.page
        .getByRole('button', { name: 'Enviar código' })
        .waitFor();
    }),
    act('press Enviar código', sendCode),
    act('fill the code, a name and a password', async (context) =>
      fillJoinForm(context, {
        code: await verificationCode(context, idOf(invitations, context.side)),
        name: 'Lúcia Fontes',
        password: 'senha-nova-123',
      }),
    ),
    act('press Participar', async ({ page }) => {
      await page.getByRole('button', { name: 'Participar' }).click();
      await page.getByText('Este email já tem uma conta').first().waitFor();
    }),
  ],
});
