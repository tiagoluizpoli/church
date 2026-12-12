import { addMember, openPerson, shownMemberId } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `view-person.admin.in-all`: the person already serves in every Ministry. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Beatriz Ferreira'),
    // Setup: she serves in Kids and Projeção; lead the other three over the API.
    act('add her to every other Ministry and reload', async ({ api, page }) => {
      const memberId = shownMemberId(page);
      for (const ministry of ['Estacionamento', 'Intercessão', 'Recepção']) {
        await addMember(api, { memberId, ministry, level: 'leader' });
      }
      await page.reload();
      await page
        .getByText(
          'Já está em todos os ministérios em que você pode adicionar.',
        )
        .waitFor();
    }),
  ],
});
