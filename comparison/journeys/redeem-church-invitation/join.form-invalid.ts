import type { PerSide } from '../_lib/invitations';
import { fillJoinForm, openNewInvitation, sendCode } from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/** Leaf `redeem-church-invitation.join.form-invalid`: a short code, no name, a short password. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    act('open the join link from the e-mail', (context) =>
      openNewInvitation(context, invitations),
    ),
    act('press Enviar código', sendCode),
    act('fill a short code, no name and a short password', (context) =>
      fillJoinForm(context, { code: '123', name: '', password: 'curta' }),
    ),
    act('press Participar', async ({ page }) => {
      await page.getByRole('button', { name: 'Participar' }).click();
      await page
        .getByText('A senha deve ter pelo menos 8 caracteres.')
        .waitFor();
    }),
  ],
});
