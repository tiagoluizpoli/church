import type { Page } from '@playwright/test';
import type { StepContext } from '@/journey';

/** A Church's id, by slug: links that name a Church carry it (`?church=`). */
export async function churchId(
  { query }: StepContext,
  slug: string,
): Promise<string> {
  const rows = await query('select id from organization where slug = $1', [
    slug,
  ]);
  const id = rows[0]?.id as string | undefined;
  if (!id) throw new Error(`no Church "${slug}"`);
  return id;
}

/** Opens the sidebar's Church menu ("Trocar de igreja"). */
export async function openChurchMenu(page: Page) {
  await page
    .getByRole('button', { name: /Igreja Semente|Igreja Colheita/ })
    .first()
    .click();
  await page.getByRole('menu').waitFor();
}

/** Waits for "Abrindo {Igreja}" to cover the screen and go. */
export async function waitUntilOpened(page: Page) {
  await page
    .getByText(/^Abrindo /)
    .first()
    .waitFor({ state: 'detached', timeout: 30_000 });
}
