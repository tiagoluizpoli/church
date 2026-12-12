import { openAddDialog, pickMinistry, tickRole } from '../_add-dialog';
import { openPerson } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `add-to-ministry-from-person.cancel`: Cancelar changes nothing and clears the form. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Rafael Moura'),
    openAddDialog(),
    pickMinistry('Projeção'),
    tickRole('Operador de Projeção'),
    act('press Cancelar', async ({ page }) => {
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'Cancelar' })
        .click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }),
    openAddDialog('open it again'),
  ],
});
