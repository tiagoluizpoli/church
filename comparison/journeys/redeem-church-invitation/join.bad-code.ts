import type { PerSide } from '../_lib/invitations';
import { fillJoinForm, openNewInvitation, sendCode } from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/** Leaf `redeem-church-invitation.join.bad-code`: a wrong code is refused and cleared. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    act('open the join link from the e-mail', (context) =>
      openNewInvitation(context, invitations),
    ),
    act('press Enviar código', sendCode),
    act('fill a wrong code, a name and a password', (context) =>
      fillJoinForm(context, {
        code: '000000',
        name: 'Marcos Teixeira',
        password: 'senha-nova-123',
      }),
    ),
    act('press Participar', async ({ page }) => {
      await page.getByRole('button', { name: 'Participar' }).click();
      await page.getByText('Esse código não funcionou').waitFor();
    }),
  ],
});
