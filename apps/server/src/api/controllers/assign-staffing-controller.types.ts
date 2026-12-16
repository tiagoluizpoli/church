import type { FastifyRequest } from 'fastify';
import type { AssignmentId } from '../../domain/branded-ids/assignment-id';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAssignmentManager } from '../../domain/contracts/application/assignment-manager';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IScheduleBuilderReader } from '../../domain/contracts/application/schedule-builder-reader';
import type { IScheduleReadModel } from '../../domain/contracts/application/schedule-read-model';
import type { ISchedulingAuthority } from '../../domain/contracts/application/scheduling-authority';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';

export interface AssertAssignmentScopeInput {
  request: FastifyRequest;
  assignmentId: AssignmentId;
}

export interface AssignStaffingControllerDependencies {
  scheduleBuilderReader: IScheduleBuilderReader;
  scheduleReadModel: IScheduleReadModel;
  assignmentManager: IAssignmentManager;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard;
  schedulingAuthority: ISchedulingAuthority;
}
