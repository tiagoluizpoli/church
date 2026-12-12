import { templateDialog } from '../_planning/helpers';
import { act, navigate } from '@/journey';

/** Event templates, then "Ver" on one template. */
export function openTemplate(name: string) {
  return [
    navigate('/app/event-templates'),
    act(`press Ver on ${name}`, async ({ page }) => {
      await page
        .getByRole('link', { name: `Ver ${name}`, exact: true })
        .first()
        .click();
      await templateDialog(page).getByTestId('template-name-input').waitFor();
    }),
  ];
}

export function removeBlock(index: number) {
  return act(`remove block ${index + 1}`, async ({ page }) => {
    const rows = templateDialog(page).getByTestId('template-time-block-row');
    const before = await rows.count();
    await rows
      .nth(index)
      .getByRole('button', { name: 'Remover', exact: true })
      .click();
    await rows.nth(before - 1).waitFor({ state: 'detached' });
  });
}

export function pressSave(then: 'list' | 'removal' | 'collision' | 'error') {
  return act('press Salvar alterações', async ({ page }) => {
    await templateDialog(page)
      .getByRole('button', { name: 'Salvar alterações' })
      .click();
    if (then === 'list') {
      await page.waitForURL((url) => url.pathname.endsWith('/event-templates'));
      await templateDialog(page).waitFor({ state: 'detached' });
    }
    if (then === 'removal')
      await page.getByTestId('template-block-removal-dialog').waitFor();
    if (then === 'collision')
      await page.getByTestId('template-collision-dialog').waitFor();
    if (then === 'error')
      await page.getByTestId('template-name-error').waitFor();
  });
}
