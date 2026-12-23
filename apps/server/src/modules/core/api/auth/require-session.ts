import type { CallerSession } from '../../domain/contracts/infrastructure/session-gateway';
import type { RequireSessionInput } from './require-session.types';
import { headersFromRequest } from '@/shared/api/utils/headers';
import { RefusalError } from '@/shared/api/utils/refusal-error';

/**
 * The caller's session, or a 401 refusal when there is none: the one check
 * behind Active Church pre-validation, the active-church routes and the
 * redemption routes. An auth-backend outage still surfaces as the gateway's
 * own error (503), never as this refusal.
 */
export async function requireSession({
  sessionGateway,
  request,
}: RequireSessionInput): Promise<CallerSession> {
  const session = await sessionGateway.lookup({
    headers: headersFromRequest(request),
  });
  if (!session) throw new RefusalError({ code: 'UNAUTHORIZED' });
  // Signed in: a failure later on is checked against a deleted account.
  request.userId = session.userId;
  return session;
}
