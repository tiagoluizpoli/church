import { signOutQuietly } from '../_lib/access';
import { inviteToKids, type PerSide } from '../_lib/invitations';
import type { StepContext } from '@/journey';

/** The address a new person is invited at; no login has it. */
export const NEW_EMAIL = 'marcos.teixeira@convidados.test';

/**
 * Igreja Semente's owner offers Kids to a new address; the page is then
 * signed out and opens the join link, as the person would from the e-mail.
 */
export async function openNewInvitation(
  context: StepContext,
  invitations: PerSide,
) {
  await context.signIn('church-owner');
  const { churchInvitation } = await inviteToKids(context, NEW_EMAIL);
  invitations[context.side] = churchInvitation;
  await signOutQuietly(context);
  await context.open(`/invitations/church/${churchInvitation}`);
  await context.page.getByRole('button', { name: 'Enviar código' }).waitFor();
}

/** Sends the code and waits for the form that takes it. */
export async function sendCode({ page }: StepContext) {
  await page.getByRole('button', { name: 'Enviar código' }).click();
  await page.getByText('Enviamos um código para').waitFor();
}

export async function fillJoinForm(
  { page }: StepContext,
  input: { code: string; name: string; password: string },
) {
  await page
    .getByRole('textbox', { name: 'Código de verificação' })
    .fill(input.code);
  await page.getByRole('textbox', { name: 'Nome' }).fill(input.name);
  await page.getByRole('textbox', { name: 'Senha' }).fill(input.password);
}
