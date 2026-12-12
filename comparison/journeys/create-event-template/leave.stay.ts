import { leaveDirty } from './_leave';
import { act, defineJourney } from '@/journey';

/** Leaf `create-event-template.leave.stay`: "Continuar editando" keeps the form. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...leaveDirty,
    act('press Continuar editando', async ({ page }) => {
      const dialog = page.getByTestId('template-leave-dialog');
      await dialog.getByRole('button', { name: 'Continuar editando' }).click();
      await dialog.waitFor({ state: 'detached' });
    }),
  ],
});
