import { openNewMinistry, typeName } from './_dialog';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `create-ministry.cancel`: Cancelar closes the dialog; nothing is created. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    navigate('/app/ministries'),
    openNewMinistry(),
    typeName('Louvor'),
    act('press Cancelar', async ({ page }) => {
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'Cancelar' })
        .click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }),
  ],
});
