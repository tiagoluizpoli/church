import type { Page } from '@playwright/test';
import { openMinistry, toastCloses } from './_people';
import { act, type Step } from '@/journey';

/** The Membros tab of a Ministry and its Adicionar pessoa dialog. */

export function openMembers(ministry: string): Step {
  return act(`open ${ministry} on Membros`, async (context) => {
    await openMinistry(ministry, 'Membros').run(context);
    await membersShown(context.page);
  });
}

export async function membersShown(page: Page) {
  await page
    .getByRole('grid', { name: /^Membros de / })
    .or(page.getByText('Ninguém neste ministério ainda.'))
    .or(page.getByText('Ninguém deste ministério com esses filtros.'))
    .first()
    .waitFor();
}

export async function searchMembers(page: Page, text: string) {
  await page.getByRole('searchbox', { name: 'Buscar' }).fill(text);
  await page.keyboard.press('Enter');
  await page.waitForURL((url) => url.searchParams.get('search') === text);
  await membersShown(page);
}

/** Finds a member by name and opens their ⋯ menu, then an item (if given). */
export function memberAction(name: string, item?: string): Step {
  return act(
    item ? `choose ${item} for ${name}` : `open ${name}'s menu`,
    async ({ page }) => {
      await searchMembers(page, name);
      await page
        .getByRole('button', { name: `Ações de ${name}`, exact: true })
        .click();
      if (!item) return;
      await page.getByRole('menuitem', { name: item }).click();
      await page
        .getByRole('dialog')
        .or(page.getByRole('alertdialog'))
        .waitFor();
    },
  );
}

export function openAddPerson(): Step {
  return act('press Adicionar pessoa', async ({ page }) => {
    await page.getByRole('button', { name: 'Adicionar pessoa' }).click();
    await page.getByRole('dialog').waitFor();
  });
}

export function findCandidate(
  text: string,
  stepName = `search "${text}"`,
): Step {
  return act(stepName, async ({ page }) => {
    await page
      .getByRole('dialog')
      .getByRole('searchbox', { name: 'Quem entra' })
      .fill(text);
    await page
      .getByRole('dialog')
      .getByRole('radio', { name: new RegExp(`^${text}`) })
      .or(page.getByRole('dialog').getByText(/^Ninguém da igreja com/))
      .first()
      .waitFor();
  });
}

/** Searches for a person and clicks their row (its label covers the radio). */
export async function selectCandidate(page: Page, name: string) {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('searchbox', { name: 'Quem entra' }).fill(name);
  await dialog.getByRole('radiogroup').getByText(name, { exact: true }).click();
  await dialog
    .getByRole('radio', { name: new RegExp(`^${name} `), checked: true })
    .waitFor();
}

/** The dialog's add button: "Adicionar <first name>". */
export function addButton(page: Page, name: string) {
  return page
    .getByRole('dialog')
    .getByRole('button', { name: `Adicionar ${name.split(' ')[0]}` });
}

export function pickCandidate(name: string): Step {
  return act(`pick ${name}`, async ({ page }) => {
    await selectCandidate(page, name);
    await addButton(page, name).waitFor();
  });
}

export async function pressAddNamed(page: Page, name: string) {
  await addButton(page, name).click();
}

export function addNamedAndWaitWindow(
  name: string,
  toast: string | RegExp = /faz parte de/,
): Step {
  return act(
    `press Adicionar ${name} and let the Desfazer window end`,
    async ({ page }) => {
      await pressAddNamed(page, name);
      await toastCloses(page, toast);
    },
  );
}
