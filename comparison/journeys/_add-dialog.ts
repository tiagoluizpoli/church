import type { Page } from '@playwright/test';
import { pickFilter, toastCloses } from './_people';
import { act, type Step } from '@/journey';

/**
 * The "Adicionar a um ministério" dialog of a person's page (and the Membros
 * tab's add flow shares its words).
 */

export function openAddDialog(
  stepName = 'open Adicionar a um ministério',
): Step {
  return act(stepName, async ({ page }) => {
    await page
      .getByRole('button', { name: 'Adicionar a um ministério' })
      .click();
    await page.getByRole('dialog').waitFor();
  });
}

export function pickMinistry(ministry: string): Step {
  return act(`pick ${ministry}`, ({ page }) =>
    pickFilter(page, 'Ministério', ministry),
  );
}

export function tickRole(role: string): Step {
  return act(`tick ${role}`, ({ page }) =>
    page.getByRole('dialog').getByRole('checkbox', { name: role }).check(),
  );
}

export function chooseLeader(): Step {
  return act('choose Líder do ministério', ({ page }) =>
    page.getByRole('radio', { name: 'Líder do ministério' }).check(),
  );
}

export async function pressAdd(page: Page) {
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Adicionar/ })
    .click();
}

/** Adds, sees "… faz parte de …", and waits for the undo window's toast to close. */
export function addAndWaitWindow(): Step {
  return act(
    'press Adicionar and let the Desfazer window end',
    async ({ page }) => {
      await pressAdd(page);
      await toastCloses(page, /faz parte de/);
    },
  );
}
