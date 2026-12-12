import { catalogAction, toastCloses } from './_people';
import { act, type Step } from '@/journey';

/** Steps for the Setores and Funções panels on a Ministry's Estrutura tab. */

function dialog(page: Parameters<Step['run']>[0]['page']) {
  return page.getByRole('dialog').or(page.getByRole('alertdialog'));
}

export function openAdd(button: 'Adicionar setor' | 'Adicionar função'): Step {
  return act(`open ${button}`, async ({ page }) => {
    await page.getByRole('main').getByRole('button', { name: button }).click();
    await dialog(page).waitFor();
  });
}

export function chooseItem(
  row: string,
  item: string,
  stepName = `choose ${item} on ${row}`,
): Step {
  return act(stepName, async ({ page }) => {
    await catalogAction(page, row, item);
    await dialog(page).waitFor();
  });
}

export function typeIn(name: string, stepName = `type "${name}"`): Step {
  return act(stepName, ({ page }) =>
    dialog(page).getByRole('textbox').fill(name),
  );
}

/** Presses a dialog button and waits for its toast to come and go. */
export function submitWithToast(button: string, toast: string): Step {
  return act(`press ${button}`, async ({ page }) => {
    await dialog(page)
      .getByRole('button', { name: button, exact: true })
      .click();
    await toastCloses(page, toast);
  });
}

/** Presses a dialog button the app refuses: the text shows in the dialog. */
export function submitRefused(
  button: string,
  text: string | RegExp,
  stepName = `press ${button}`,
): Step {
  return act(stepName, async ({ page }) => {
    await dialog(page)
      .getByRole('button', { name: button, exact: true })
      .click();
    await dialog(page).getByText(text).first().waitFor();
  });
}

export function cancelDialog(): Step {
  return act('press Cancelar', async ({ page }) => {
    await dialog(page).getByRole('button', { name: 'Cancelar' }).click();
    await dialog(page).waitFor({ state: 'detached' });
  });
}
