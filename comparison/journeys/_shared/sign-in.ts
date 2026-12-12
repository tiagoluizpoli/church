import type { Page } from '@playwright/test';
import { signInThroughForm } from '../_lib/access';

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
  await signInThroughForm(page, email);
  await page.waitForURL((url) => url.pathname.startsWith('/app'));
}
