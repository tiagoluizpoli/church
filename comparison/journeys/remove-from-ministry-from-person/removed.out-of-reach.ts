import { openPerson, toastCloses } from '../_people';
import { chooseRowAction, dialogOf } from '../_person-actions';
import { act, defineJourney } from '@/journey';

/** Leaf `remove-from-ministry-from-person.removed.out-of-reach`: then the person is gone. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openPerson('Beatriz Ferreira'),
    chooseRowAction('Kids', 'Remover do ministério'),
    act('press Remover', async ({ page }) => {
      await dialogOf(page)
        .getByRole('button', { name: 'Remover', exact: true })
        .click();
      await toastCloses(page, 'Beatriz Ferreira não faz mais parte de Kids.');
      await page.getByText('Este membro não foi encontrado.').waitFor();
    }),
  ],
});
