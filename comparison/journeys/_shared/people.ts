import { now } from '@church/time';
import type { Page } from '@playwright/test';
import { toastGone } from './toasts';
import { ACCESS } from '@/app-calls';
import { act, navigate, type Step } from '@/journey';

/** Shared steps for Pessoas, Convites and the invite dialog. */

export const openPeople = (name = 'open Pessoas') =>
  navigate('/app/people', name);
export const openInvitations = (name = 'open Convites') =>
  navigate('/app/people/invitations', name);

export const inviteDialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Convidar pessoa para a igreja' });

export interface Invite {
  email?: string;
  as?: 'Voluntário' | 'Líder do ministério' | 'Administrador';
  ministry?: string;
  roles?: string[];
}

/** “Convidar pessoa”, then fills what is given; does not send. */
export async function fillInvite(page: Page, invite: Invite) {
  if (!(await inviteDialog(page).isVisible())) {
    await page.getByRole('button', { name: 'Convidar pessoa' }).click();
  }
  const dialog = inviteDialog(page);
  await dialog.waitFor();
  if (invite.email !== undefined) {
    await dialog.getByRole('textbox', { name: 'E-mail' }).fill(invite.email);
  }
  if (invite.as) await dialog.getByRole('radio', { name: invite.as }).check();
  if (invite.ministry) {
    await dialog.getByRole('combobox', { name: 'Ministério' }).click();
    await page
      .getByRole('option', { name: invite.ministry, exact: true })
      .click();
  }
  for (const role of invite.roles ?? []) {
    await dialog.getByRole('checkbox', { name: role, exact: true }).check();
  }
}

export const fillInviteStep = (name: string, invite: Invite): Step =>
  act(name, ({ page }) => fillInvite(page, invite));

/** “Enviar convite”, then waits for the toast or the message the dialog shows. */
export const sendInvite = (
  until: string | RegExp,
  name = 'press Enviar convite',
): Step =>
  act(name, async ({ page }) => {
    await inviteDialog(page)
      .getByRole('button', { name: 'Enviar convite' })
      .click();
    const shown = page.getByText(until).first();
    await shown.waitFor();
    // A toast closes on a timer: hovering holds it for the capture.
    if (
      await page.locator('[data-sonner-toast]').filter({ has: shown }).count()
    ) {
      await shown.hover();
    }
  });

/** Waits until the São Paulo clock is not about to turn the minute (times shown to the minute). */
export async function awayFromMinuteTurn() {
  // An Instant is ISO 8601 (`…T21:50:12.345Z`): characters 17–18 are the seconds.
  while (Number(now().slice(17, 19)) > 45) await Bun.sleep(1_000);
}

/** The ⋯ menu of an invitation row, then one of its items. */
export async function invitationRowAction(
  page: Page,
  email: string,
  item: 'Reenviar' | 'Revogar',
) {
  await page
    .getByRole('button', { name: `Ações do convite para ${email}` })
    .click();
  await page.getByRole('menuitem', { name: item }).click();
}

export const revokeDialog = (page: Page, email: string) =>
  page.getByRole('alertdialog', { name: `Revogar o convite para ${email}?` });

/** ⋯ “Revogar” and “Revogar convite”, until the toast is held. */
export async function revoke(page: Page, email: string, hold = true) {
  await invitationRowAction(page, email, 'Revogar');
  await revokeDialog(page, email)
    .getByRole('button', { name: 'Revogar convite' })
    .click();
  const toast = page.getByText(`Convite para ${email} revogado`).first();
  await toast.waitFor();
  if (hold) await toast.hover();
  else await toast.waitFor({ state: 'detached' });
}

/** Sends one invitation through the dialog and waits until its toast is gone. */
export async function invite(page: Page, invitation: Invite) {
  await fillInvite(page, invitation);
  await inviteDialog(page)
    .getByRole('button', { name: 'Enviar convite' })
    .click();
  const toast = page
    .getByText(/^(Convite enviado para|O convite para)/)
    .first();
  await toast.waitFor();
  await inviteDialog(page).waitFor({ state: 'detached' });
  await toastGone(page, /^(Convite enviado para|O convite para)/);
}

/** Sílvia Tavares's member id (ChurchAdmin, serves in no Ministry); the seed derives it. */
export const SILVIA_MEMBER = '5abb470d-5c1a-81cf-b48e-80f60a9394d8';

/** Pessoas → search → the person's page → “Acesso e configurações”. */
export async function openAccessOf(page: Page, name: string) {
  await page.getByRole('searchbox', { name: 'Nome ou e-mail' }).fill(name);
  await page.getByRole('link', { name: `Ver ${name}` }).click();
  await page.getByRole('link', { name: 'Acesso e configurações' }).click();
  await page.getByRole('region', { name: ACCESS.section }).waitFor();
}

/** Lowers an Administrador from their Acesso tab and waits for the toast to go. */
export async function removeAdmin(page: Page, toast: string | RegExp) {
  await page.getByRole('button', { name: ACCESS.takeAdmin }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: ACCESS.takeConfirm })
    .click();
  const shown = page.getByText(toast).first();
  await shown.waitFor();
  await shown.waitFor({ state: 'detached' });
}

/**
 * Convites filtered to one Ministry. Two Ministry invitations of one address tie on
 * expiry and then order by their ids, random per side: one Ministry shows one of them.
 */
export async function invitationsOfMinistry(
  page: Page,
  open: (path: string) => Promise<void>,
  ministry: string,
) {
  await open('/app/people/invitations');
  await page.getByRole('combobox', { name: 'Ministério' }).click();
  await page.getByRole('option', { name: ministry, exact: true }).click();
  await page.waitForURL((url) => url.search.includes('ministry'));
}

/** Presses the button that starts making someone Administrador. */
export async function startGiveAdmin(page: Page) {
  await page.getByRole('button', { name: ACCESS.giveAdmin }).click();
  const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'));
  await dialog.waitFor();
  return dialog;
}

/** Makes the person of the open Acesso tab Administrador, on either side. */
export async function giveAdmin(page: Page) {
  const dialog = await startGiveAdmin(page);
  const role = dialog.getByRole('radio', { name: /^Administrador/ });
  if (await role.count()) await role.click();
  await dialog.getByRole('button', { name: ACCESS.giveAdmin }).click();
}
