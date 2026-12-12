import { chooseMenuItem, editDialog } from '../_planning/helpers';
import { act } from '@/journey';

/** "Editar horários" from an Event row's ⋯ menu. */
export function openEdit(title: string) {
  return act(`choose Editar horários on ${title}`, async ({ page }) => {
    await chooseMenuItem(page, title, 'Editar horários');
    await editDialog(page).waitFor();
  });
}
