import {
  fillInvite,
  fillInviteStep,
  inviteDialog,
  openPeople,
  sendInvite,
} from '../_shared/people';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `invite-to-church.leader.several-ministries`: a leader of two Ministries picks one. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: the Church admin makes Natália leader of Recepção as well as Kids.
    openPeople(),
    act('make Natália leader of Recepção', async ({ page }) => {
      await page
        .getByRole('searchbox', { name: 'Nome ou e-mail' })
        .fill('Natália');
      await page.getByRole('link', { name: 'Ver Natália Viana' }).click();
      await page
        .getByRole('button', { name: 'Adicionar a um ministério' })
        .click();
      const dialog = page.getByRole('dialog', {
        name: /^Adicionar Natália Viana/,
      });
      await dialog.getByRole('combobox', { name: 'Ministério' }).click();
      await page.getByRole('option', { name: 'Recepção', exact: true }).click();
      await dialog.getByRole('radio', { name: 'Líder do ministério' }).check();
      await dialog
        .getByRole('button', { name: 'Adicionar', exact: true })
        .click();
      await dialog.waitFor({ state: 'detached' });
      // The undo toast counts down the seconds: wait until it is gone.
      const undo = page.getByText('Natália Viana agora faz parte de Recepção');
      await undo.first().waitFor();
      await undo.first().waitFor({ state: 'detached', timeout: 60_000 });
    }),
    signInAs('ministry-admin'),
    openPeople('open Pessoas as Natália'),
    act('open the Ministério choices', async ({ page }) => {
      await fillInvite(page, { email: 'joana.melo@convidados.test' });
      await inviteDialog(page)
        .getByRole('combobox', { name: 'Ministério' })
        .click();
    }),
    act('pick Recepção', ({ page }) =>
      page.getByRole('option', { name: 'Recepção', exact: true }).click(),
    ),
    fillInviteStep('tick Recepcionista', { roles: ['Recepcionista'] }),
    sendInvite(/^Convite enviado para/),
  ],
});
