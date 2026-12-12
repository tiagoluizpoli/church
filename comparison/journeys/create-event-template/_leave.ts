import { templateDialog } from '../_planning/helpers';
import { newTemplate } from './_open';
import { act } from '@/journey';

/** A name typed, then Cancelar: "Sair sem salvar?". */
export const leaveDirty = [
  ...newTemplate,
  act('type a name', ({ page }) =>
    templateDialog(page).getByTestId('template-name-input').fill('Encontro'),
  ),
  act('press Cancelar', async ({ page }) => {
    await page.getByTestId('cancel-template-button').click();
    await page.getByTestId('template-leave-dialog').waitFor();
  }),
];
