import path from 'node:path';
import type { Page } from '@playwright/test';
import { seedPassword } from '@/screens-personas';

/** The repository root of this harness checkout: the seed password is the same on both sides. */
const ROOT = path.join(import.meta.dir, '..', '..', '..');

/**
 * Signs in through the sign-in page as a seeded User who is not one of the
 * personas (e.g. Igreja Colheita's ChurchAdmin), for a journey's setup.
 */
export async function signInByForm(
  input: { page: Page; open: (appPath: string) => Promise<void> },
  email: string,
) {
  const { page } = input;
  await page.context().clearCookies();
  await input.open('/login');
  await fillSignIn(page, email);
  await page.waitForURL((url) => url.pathname.startsWith('/app'));
}

/** Fills and sends the sign-in form already on screen. */
export async function fillSignIn(page: Page, email: string) {
  await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(seedPassword(ROOT));
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}
