import { openAddDialog, pickMinistry } from '../_add-dialog';
import { openPerson } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `add-to-ministry-from-person.no-role`: no Role ticked keeps Adicionar disabled. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Rafael Moura'),
    openAddDialog(),
    pickMinistry('Recepção'),
    act('see Adicionar disabled', async ({ page }) => {
      await page.getByText('Marque pelo menos uma função.').waitFor();
      const add = page
        .getByRole('dialog')
        .getByRole('button', { name: 'Adicionar' });
      if (await add.isEnabled()) throw new Error('Adicionar is enabled');
    }),
  ],
});
