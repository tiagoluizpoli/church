import { emailOf } from '../_lib/access';
import { inviteToKids, type PerSide } from '../_lib/invitations';
import type { StepContext } from '@/journey';

/**
 * Igreja Semente's owner offers Kids (and the Church) to Lúcia, who has no
 * Church yet; Lúcia is signed in after. Keeps both invitation ids per side.
 */
export async function offerKidsToLucia(
  context: StepContext,
  ids: { ministry: PerSide; church: PerSide },
) {
  await context.signIn('church-owner');
  const offer = await inviteToKids(context, emailOf('no-church'));
  ids.ministry[context.side] = offer.ministryInvitation;
  ids.church[context.side] = offer.churchInvitation;
  await context.signIn('no-church');
}

export async function openOffer({ open, page }: StepContext, id: string) {
  await open(`/app/invitations/ministry/${id}`);
  await page.getByRole('button', { name: 'Aceitar' }).waitFor();
}
