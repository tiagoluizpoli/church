import { fillInviteStep, inviteDialog, openPeople } from '../_shared/people';
import { act, defineJourney } from '@/journey';

/** Leaf `invite-to-church.cancel`: “Cancelar” sends nothing; reopening keeps what was typed. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openPeople(),
    fillInviteStep('type an e-mail', { email: 'joana.melo@convidados.test' }),
    act('press Cancelar', async ({ page }) => {
      await inviteDialog(page)
        .getByRole('button', { name: 'Cancelar' })
        .click();
      await inviteDialog(page).waitFor({ state: 'detached' });
    }),
    act('open the form again', async ({ page }) => {
      await page.getByRole('button', { name: 'Convidar pessoa' }).click();
      await inviteDialog(page).waitFor();
    }),
  ],
});
