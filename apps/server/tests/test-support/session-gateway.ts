import { auth } from '@/main/di/server-auth';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import { BetterAuthSessionGateway } from '@/modules/core/infrastructure/services/better-auth-session-gateway';

/**
 * The session lookup the composition root builds, over this test file's
 * server auth instance (usually its `vi.mock` of `@/main/di/server-auth`).
 */
export function testSessionGateway(): SessionGateway {
  return new BetterAuthSessionGateway({ auth });
}
