import type { FastifyRequest } from 'fastify';
import type { AssignmentId } from '../../domain/branded-ids/assignment-id';
import type { IAssignmentManager } from '../../domain/contracts/application/assignment-manager';
import type { IScheduleBuilderReader } from '../../domain/contracts/application/schedule-builder-reader';
import type { IScheduleReadModel } from '../../domain/contracts/application/schedule-read-model';
import type { ISchedulingAuthority } from '../../domain/contracts/application/scheduling-authority';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';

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
  authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;
  schedulingAuthority: ISchedulingAuthority;
}
