import { emailOf } from '../_lib/access';
import {
  idOf,
  inviteToKids,
  type PerSide,
  signInAsColheitaAdmin,
} from '../_lib/invitations';
import type { StepContext } from '@/journey';

/**
 * Igreja Colheita offers its Kids Ministry to a persona who volunteers in
 * Igreja Semente; the persona is signed in again after.
 */
export async function offerColheitaKids(
  context: StepContext,
  persona: string,
  invitations: PerSide,
) {
  await signInAsColheitaAdmin(context);
  const offer = await inviteToKids(
    context,
    emailOf(persona),
    'igreja-colheita',
  );
  invitations[context.side] = offer.ministryInvitation;
  await context.signIn(persona);
}

/** Opens the offer and accepts it: the transfer choice shows. */
export async function acceptOffer(context: StepContext, invitations: PerSide) {
  await context.open(
    `/app/invitations/ministry/${idOf(invitations, context.side)}`,
  );
  await context.page.getByRole('button', { name: 'Aceitar' }).click();
  await context.page
    .getByRole('button', { name: 'Transferir meu perfil de voluntário' })
    .waitFor();
}

export async function chooseTransfer({ page }: StepContext) {
  await page
    .getByRole('button', { name: 'Transferir meu perfil de voluntário' })
    .click();
  await page.getByRole('heading', { name: 'Revise a transferência' }).waitFor();
}

export async function acknowledgeAndContinue({ page }: StepContext) {
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page
    .getByRole('heading', { name: 'Confirmar transferência de voluntário' })
    .waitFor();
}

export async function fillConfirm(
  { page }: StepContext,
  input: { password: string; churchName: string },
) {
  await page.getByRole('textbox', { name: 'Senha' }).fill(input.password);
  await page
    .getByRole('textbox', { name: 'Digite Igreja Colheita para confirmar' })
    .fill(input.churchName);
}

export const CONFIRM = 'Confirmar transferência de voluntário';
