import type {
  AuthenticatedRedeemer,
  RequireRedeemerInput,
} from './require-redeemer.types';
import { requireSession } from './require-session';
import { RefusalError } from '@/shared/api/utils/refusal-error';

/**
 * Every existing-member lifecycle route needs an authenticated User but no
 * Active Church — unlike `createActiveChurchPreValidation`, the intended
 * Church may not be active (or membered) yet. Forwards the raw cookie
 * header as-is, matching how the identity gateway forwards it to Better
 * Auth for `acceptChurchInvitation` / `rejectChurchInvitation`.
 */
export async function requireRedeemer({
  sessionGateway,
  request,
}: RequireRedeemerInput): Promise<AuthenticatedRedeemer> {
  const session = await requireSession({ sessionGateway, request });
  const sessionCookie = request.headers.cookie;
  if (!sessionCookie) throw new RefusalError({ code: 'UNAUTHORIZED' });
  return { userId: session.userId, sessionCookie };
}
