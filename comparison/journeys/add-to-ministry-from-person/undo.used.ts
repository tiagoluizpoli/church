import {
  openAddDialog,
  pickMinistry,
  pressAdd,
  tickRole,
} from '../_add-dialog';
import { openPerson } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `add-to-ministry-from-person.undo.used`: Desfazer in time takes the add back. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Rafael Moura'),
    openAddDialog(),
    pickMinistry('Projeção'),
    tickRole('Operador de Projeção'),
    // One step: the toast counts down, so it is never captured mid-window.
    act('press Adicionar, then Desfazer', async ({ page }) => {
      await pressAdd(page);
      const toast = page
        .locator('[data-sonner-toast]')
        .filter({ hasText: /faz parte de/ });
      await toast.getByRole('button', { name: 'Desfazer' }).click();
      await toast.waitFor({ state: 'detached' });
      await page
        .getByRole('row', { name: 'Projeção' })
        .waitFor({ state: 'detached' });
    }),
  ],
});
