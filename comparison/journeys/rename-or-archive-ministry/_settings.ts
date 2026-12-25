import { toastCloses } from '../_people';
import { act, type Step } from '@/journey';

/** The Configurações tab of a Ministry: its name form and Arquivar. */

export function typeMinistryName(
  name: string,
  stepName = `type "${name}"`,
): Step {
  return act(stepName, ({ page }) =>
    page.getByRole('main').getByRole('textbox', { name: 'Nome' }).fill(name),
  );
}

export function saveName(outcome: { toast: string } | { error: string }): Step {
  return act('press Salvar', async ({ page }) => {
    await page
      .getByRole('main')
      .getByRole('button', { name: 'Salvar' })
      .first()
      .click();
    if ('toast' in outcome) await toastCloses(page, outcome.toast);
    else await page.getByText(outcome.error).waitFor();
  });
}

export function openArchive(): Step {
  return act('press Arquivar ministério', async ({ page }) => {
    await page.getByRole('button', { name: 'Arquivar ministério' }).click();
    await page.getByRole('alertdialog').or(page.getByRole('dialog')).waitFor();
  });
}
