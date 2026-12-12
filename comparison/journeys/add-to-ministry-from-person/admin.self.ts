import {
  openAddDialog,
  pickMinistry,
  pressAdd,
  tickRole,
} from '../_add-dialog';
import { openPerson, toastCloses } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `add-to-ministry-from-person.admin.self`: Sílvia adds herself; nobody is told. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Sílvia Tavares', 'open her own page'),
    openAddDialog(),
    pickMinistry('Kids'),
    tickRole('Auxiliar'),
    act('press Adicionar and let the Desfazer window end', async ({ page }) => {
      await pressAdd(page);
      await page.getByText('Ninguém recebe aviso.').waitFor();
      await toastCloses(page, 'Você agora faz parte de Kids.');
    }),
  ],
});
