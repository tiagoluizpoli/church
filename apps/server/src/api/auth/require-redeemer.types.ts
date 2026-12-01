import type { FastifyRequest } from 'fastify';
import type { UserId } from '../../domain/branded-ids';
import type { SessionGateway } from '../../domain/contracts/infrastructure';

export interface AuthenticatedRedeemer {
  userId: ReturnType<typeof UserId.from>;
  /** The caller's own cookie header, forwarded as-is to Better Auth — never minted here. */
  sessionCookie: string;
}

export interface RequireRedeemerInput {
  sessionGateway: SessionGateway;
  request: FastifyRequest;
}
