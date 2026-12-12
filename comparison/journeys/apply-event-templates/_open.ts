import {
  createCycle,
  LATER_MONTH,
  openCycle,
  perSide,
  setup,
} from '../_planning/helpers';
import type { StepContext } from '@/journey';
import { act } from '@/journey';

/** A Draft three months ahead (after `before`), opened, with "Aplicar modelo" pressed. */
export function applyDialog(
  before?: (context: StepContext, cycleId: string) => Promise<void>,
) {
  const cycle = perSide<string>();
  return [
    setup('create a Draft three months ahead', cycle, async (context) => {
      const id = await createCycle(context, LATER_MONTH);
      await before?.(context, id);
      return id;
    }),
    openCycle('open the Draft', cycle.get),
    act('press Aplicar modelo', async ({ page }) => {
      await page.getByTestId('open-apply-templates-dialog-button').click();
      await page
        .getByTestId('apply-template-option')
        .first()
        .or(page.getByTestId('apply-templates-empty'))
        .waitFor();
    }),
  ];
}

/** Unticks the named templates in the open Apply dialog. */
export function untick(names: string[]) {
  return act(`untick ${names.join(', ')}`, async ({ page }) => {
    for (const name of names) {
      await page
        .getByTestId('apply-template-option')
        .filter({ hasText: name })
        .getByRole('checkbox')
        .click();
    }
  });
}

export function pressApply(then: 'closed' | 'leftovers') {
  return act('press Aplicar modelos selecionados', async ({ page }) => {
    await page.getByTestId('apply-templates-button').click();
    if (then === 'leftovers')
      await page.getByTestId('apply-leftovers').waitFor();
    else await page.getByRole('dialog').waitFor({ state: 'detached' });
  });
}
