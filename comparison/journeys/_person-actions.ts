import type { Page } from '@playwright/test';
import { ministryRowAction, toastCloses } from './_people';
import { act, type Step } from '@/journey';

/** Steps for the ⋯ actions on a person's Ministry rows (and on a Ministry's Membros tab). */

export function chooseRowAction(
  ministry: string,
  item: string,
  stepName = `choose ${item} on ${ministry}`,
): Step {
  return act(stepName, async ({ page }) => {
    await ministryRowAction(page, ministry, item);
    await page.getByRole('dialog').or(page.getByRole('alertdialog')).waitFor();
  });
}

export function dialogOf(page: Page) {
  return page.getByRole('dialog').or(page.getByRole('alertdialog'));
}

export function press(button: string, stepName = `press ${button}`): Step {
  return act(stepName, ({ page }) =>
    dialogOf(page).getByRole('button', { name: button, exact: true }).click(),
  );
}

/** Presses a dialog's button, sees the toast, and waits for it to close. */
export function confirmWithToast(button: string, toast: string | RegExp): Step {
  return act(`press ${button}`, async ({ page }) => {
    await dialogOf(page)
      .getByRole('button', { name: button, exact: true })
      .click();
    await toastCloses(page, toast);
  });
}

/** Presses a dialog's button that the server refuses: the dialog stays with this text. */
export function confirmRefused(button: string, text: string | RegExp): Step {
  return act(`press ${button}`, async ({ page }) => {
    await dialogOf(page)
      .getByRole('button', { name: button, exact: true })
      .click();
    await dialogOf(page).getByText(text).first().waitFor();
  });
}

/** The dialog refuses before any press: the text shows and the button is disabled. */
export function refusedUpFront(button: string, text: string | RegExp): Step {
  return act(`see ${button} disabled`, async ({ page }) => {
    await dialogOf(page).getByText(text).first().waitFor();
    const save = dialogOf(page).getByRole('button', {
      name: button,
      exact: true,
    });
    if (await save.isEnabled()) throw new Error(`${button} is enabled`);
  });
}

export function setRole(role: string, ticked: boolean): Step {
  return act(`${ticked ? 'tick' : 'untick'} ${role}`, ({ page }) =>
    dialogOf(page).getByRole('checkbox', { name: role }).setChecked(ticked),
  );
}
