import type { FastifyRequest } from 'fastify';
import type { ChurchId } from '../../domain/branded-ids/church-id';
import type { UserId } from '../../domain/branded-ids/user-id';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';

export interface ResolveActiveChurchAndPersistInput {
  resolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  request: FastifyRequest;
  userId: UserId;
  activeOrganizationId: ChurchId | null;
}
