import {
  fillInviteStep,
  inviteDialog,
  openPeople,
  sendInvite,
} from '../_shared/people';
import { act, defineJourney } from '@/journey';

/** Leaf `invite-to-church.ministry.ministry-without-roles`: a new Ministry has no Roles yet. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: a new Ministry, which starts with no Roles.
    act('create the Ministry Louvor', async ({ open, page }) => {
      await open('/app/ministries');
      await page.getByRole('button', { name: 'Novo ministério' }).click();
      await page.getByRole('dialog').getByRole('textbox').fill('Louvor');
      await page.getByRole('button', { name: 'Criar ministério' }).click();
      await page.getByText('Ministério criado').first().waitFor();
    }),
    openPeople(),
    fillInviteStep('invite a Volunteer to Louvor', {
      email: 'joana.melo@convidados.test',
      ministry: 'Louvor',
    }),
    act('choose Líder do ministério', async ({ page }) => {
      await inviteDialog(page)
        .getByRole('radio', { name: 'Líder do ministério' })
        .check();
    }),
    sendInvite(/^Convite enviado para/),
  ],
});
