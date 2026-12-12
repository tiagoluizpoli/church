import {
  awayFromMinuteTurn,
  fillInviteStep,
  openInvitations,
  sendInvite,
} from '../_shared/people';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `invite-to-church.ministry.joins-expired-offer`: Fábio’s expired offer revives with a Kids invitation. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openInvitations(),
    fillInviteStep('fill the invitation', {
      email: 'fabio.lima@convidados.test',
      ministry: 'Kids',
      roles: ['Auxiliar'],
    }),
    // The revived offer's expiry shows to the minute.
    wait('the clock is clear of the minute turn', () => awayFromMinuteTurn()),
    sendInvite(/^Convite enviado para/),
    // Fábio's two rows tie on expiry and then order by their random ids, which differ
    // per side: the older Estacionamento row alone shows it is Pendente again.
    act(
      'look at Convites again, only Estacionamento',
      async ({ open, page }) => {
        await open('/app/people/invitations');
        await page.getByRole('combobox', { name: 'Ministério' }).click();
        await page.getByRole('option', { name: 'Estacionamento' }).click();
        await page.waitForURL((url) => url.search.includes('ministry'));
      },
    ),
  ],
});
