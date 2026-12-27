import type {
  IMinistrySchedulingManager,
  MinistrySchedulingView,
} from '../../domain/contracts/application/ministry-scheduling-manager';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import type { RequestCallerInput } from '@/modules/core/api/utils/request-caller.types';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { IMinistryManager } from '@/modules/core/domain/contracts/application/ministry-manager';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';

export interface MinistrySchedulingControllerDependencies {
  ministryManager: IMinistryManager;
  ministrySchedulingManager: IMinistrySchedulingManager;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;
}

export interface AnswerForInput extends RequestCallerInput {
  view: MinistrySchedulingView;
  ministryId: MinistryId;
}
