import { act, type Step } from '@/journey';

/** The Novo ministério dialog. */

export function openNewMinistry(stepName = 'press Novo ministério'): Step {
  return act(stepName, async ({ page }) => {
    await page.getByRole('button', { name: 'Novo ministério' }).click();
    await page.getByRole('dialog').waitFor();
  });
}

export function typeName(name: string, stepName = `type "${name}"`): Step {
  return act(stepName, ({ page }) =>
    page.getByRole('dialog').getByRole('textbox').fill(name),
  );
}

export function pressCreateRefused(text: string): Step {
  return act('press Criar ministério', async ({ page }) => {
    await page.getByRole('button', { name: 'Criar ministério' }).click();
    await page.getByRole('dialog').getByText(text).waitFor();
  });
}
