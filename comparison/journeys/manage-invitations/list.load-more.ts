import { invite, openInvitations } from '../_shared/people';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `manage-invitations.list.load-more`: 22 waiting invitations, 20 per page. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openInvitations(),
    act('invite 18 more people', async ({ page }) => {
      for (let n = 1; n <= 18; n += 1) {
        await invite(page, {
          email: `convidado${String(n).padStart(2, '0')}@convidados.test`,
          ministry: 'Recepção',
          roles: ['Recepcionista'],
        });
      }
    }),
    navigate('/app/people/invitations', 'open Convites again'),
    act('press Carregar mais', async ({ page }) => {
      await page.getByRole('button', { name: 'Carregar mais' }).click();
      await page
        .getByRole('button', { name: 'Carregar mais' })
        .waitFor({ state: 'detached' });
    }),
  ],
});
