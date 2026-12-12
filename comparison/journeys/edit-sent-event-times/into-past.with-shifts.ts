import {
  applyTemplates,
  CURRENT,
  createCycle,
  editDialog,
  openCycle,
  perSide,
  sendCycle,
  setup,
  templateId,
} from '../_planning/helpers';
import { editIntoPast } from './_into-past';
import { act, defineJourney } from '@/journey';

const cycle = perSide<string>();

/**
 * Leaf `edit-sent-event-times.into-past.with-shifts`: "Culto de Quarta"
 * applied and sent (its Usual setup gives it Shifts), then its last
 * Wednesday moved to times already over.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // shortcut: needs a Wednesday left in this month (the seed fills the next
    // two); in a month's last days pick another weekday's template instead.
    setup('create a Sent Cycle with Shifts', cycle, async (context) => {
      const id = await createCycle(context, CURRENT);
      await applyTemplates(context, id, [
        await templateId(context, 'Culto de Quarta'),
      ]);
      await sendCycle(context, id);
      return id;
    }),
    openCycle('open the Sent Cycle', cycle.get),
    act(
      'choose Editar horários on the last Culto de Quarta',
      async ({ page }) => {
        await page
          .getByRole('button', {
            name: 'Ações de Culto de Quarta',
            exact: true,
          })
          .last()
          .click();
        await page.getByRole('menuitem', { name: 'Editar horários' }).click();
        await editDialog(page).waitFor();
      },
    ),
    ...editIntoPast(),
  ],
});
