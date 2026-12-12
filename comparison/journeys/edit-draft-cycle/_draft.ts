import {
  createCycle,
  DRAFT,
  draftWithEvents,
  openCycle,
  openDialog,
  perSide,
  setup,
} from '../_planning/helpers';
import { act } from '@/journey';

/** A Draft (with Events unless `empty`), opened, with "Editar ciclo" pressed. */
export function editDraft({ empty = false } = {}) {
  const cycle = perSide<string>();
  return [
    setup('create a Draft', cycle, async (context) =>
      empty
        ? createCycle(context, DRAFT)
        : (await draftWithEvents(context)).cycleId,
    ),
    openCycle('open the Draft', cycle.get),
    act('press Editar ciclo', ({ page }) => openDialog(page, 'Editar ciclo')),
  ];
}

/** A Draft with Events, opened, with "Excluir rascunho" pressed. */
export function deleteDraft() {
  const cycle = perSide<string>();
  return [
    setup(
      'create a Draft',
      cycle,
      async (context) => (await draftWithEvents(context)).cycleId,
    ),
    openCycle('open the Draft', cycle.get),
    act('press Excluir rascunho', async ({ page }) => {
      await page.getByRole('button', { name: 'Excluir rascunho' }).click();
      await page.getByTestId('cycle-delete-count').waitFor();
    }),
  ];
}
