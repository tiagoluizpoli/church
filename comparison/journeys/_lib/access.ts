import path from 'node:path';
import type { Page } from '@playwright/test';
import type { StepContext } from '@/journey';
import { screensPersonas, seedPassword } from '@/screens-personas';

/**
 * Shared helpers for the access journeys (#1564): signing in through the
 * form as a person would, and reading what only an e-mail would carry.
 */

/** The seed's persona password, from this checkout (the sides' seed is the same). */
export const PASSWORD = seedPassword(
  path.join(import.meta.dir, '..', '..', '..'),
);

export function emailOf(persona: string): string {
  const found = screensPersonas().find(({ key }) => key === persona);
  if (!found || found.kind !== 'signed-in') {
    throw new Error(`no seed user for persona "${persona}"`);
  }
  return found.email;
}

/** Fills the sign-in form; the caller waits for where it leads. */
export async function fillSignIn(
  page: Page,
  { email, password }: { email: string; password: string },
) {
  await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
  await page.getByRole('textbox', { name: 'Senha' }).fill(password);
}

/**
 * Signs in through the form on screen as a seed User, and waits until the URL
 * leaves /login and the form is gone (the router moves the URL before the next
 * page renders).
 */
export async function signInThroughForm(page: Page, email: string) {
  await fillSignIn(page, { email, password: PASSWORD });
  const submit = page.getByRole('button', { name: 'Entrar', exact: true });
  await submit.click();
  await page.waitForURL((url) => url.pathname !== '/login');
  await submit.waitFor({ state: 'detached' });
}

/** Drops the session cookie, as if the person had never signed in here. */
export async function signOutQuietly({ page }: StepContext) {
  await page.context().clearCookies();
}

/** The token of the latest password reset link sent to a persona. */
export async function resetToken(
  { query }: StepContext,
  persona: string,
): Promise<string> {
  const rows = await query(
    `select v.identifier from verification v join "user" u on u.id = v.value
     where u.email = $1 and v.identifier like 'reset-password:%'
     order by v.created_at desc limit 1`,
    [emailOf(persona)],
  );
  const identifier = rows[0]?.identifier as string | undefined;
  if (!identifier) throw new Error(`no reset link for ${persona}`);
  return identifier.slice('reset-password:'.length);
}

/** Asks for a reset link over the API, as "Esqueceu a senha?" does. */
export async function requestReset(context: StepContext, persona: string) {
  await context.api({
    method: 'POST',
    path: '/api/auth/request-password-reset',
    body: { email: emailOf(persona), redirectTo: '/reset-password' },
  });
}
