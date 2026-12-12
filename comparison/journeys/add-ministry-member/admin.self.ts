import { tickRole } from '../_add-dialog';
import {
  openAddPerson,
  openMembers,
  pickCandidate,
  pressAddNamed,
} from '../_members';
import { toastCloses } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `add-ministry-member.admin.self`: Sílvia adds herself; nobody is told. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMembers('Kids'),
    openAddPerson(),
    pickCandidate('Sílvia Tavares'),
    tickRole('Auxiliar'),
    act('press Adicionar and let the Desfazer window end', async ({ page }) => {
      await pressAddNamed(page, 'Sílvia Tavares');
      await page.getByText('Ninguém recebe aviso.').waitFor();
      await toastCloses(page, 'Você agora faz parte de Kids.');
    }),
  ],
});
