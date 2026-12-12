import { openAccessOf, openPeople, removeAdmin } from '../_shared/people';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `change-church-access.self.last-admin`: the only Administrador cannot step down. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: Sílvia stops being Administrador, so Helena is the only one.
    openPeople(),
    act('remove Sílvia’s Administrador access', async ({ page }) => {
      await openAccessOf(page, 'Sílvia Tavares');
      await removeAdmin(page, 'Sílvia Tavares não é mais Administrador.');
    }),
    act('open Helena Duarte’s own Acesso tab', async ({ open, page }) => {
      await open('/app/people');
      await openAccessOf(page, 'Helena Duarte');
    }),
    // Remover Administrador is disabled for the only one, with the reason beside it.
    wait('the only-Administrador reason shows', ({ page }) =>
      page.getByText(/^O único Administrador desta Igreja\./).waitFor(),
    ),
  ],
});
