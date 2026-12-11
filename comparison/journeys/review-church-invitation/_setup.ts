import { emailOf } from '../_lib/access';
import { inviteAdmin, type PerSide } from '../_lib/invitations';
import type { StepContext } from '@/journey';

/** Igreja Semente's owner invites Lúcia (no Church yet) as Administrador; Lúcia is signed in after. */
export async function inviteLucia(context: StepContext, invitations: PerSide) {
  await context.signIn('church-owner');
  invitations[context.side] = await inviteAdmin(context, emailOf('no-church'));
  await context.signIn('no-church');
}
