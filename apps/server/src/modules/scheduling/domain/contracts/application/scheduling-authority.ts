import type { MinistryParticipationId } from '../../branded-ids/ministry-participation-id';
import type { ShiftId } from '../../branded-ids/shift-id';
import type { AuthorityDecision } from '@/modules/core/domain/authority/types';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type {
  AuthorityCaller,
  IAuthorityManager,
} from '@/modules/core/domain/contracts/application/authority-manager';
import type { SchedulingMinistryRepository } from '@/modules/scheduling/domain/contracts/infrastructure/scheduling-ministry.repository';
import type {
  SchedulingMinistryPermission,
  SchedulingPermissionQuestion,
} from '@/modules/scheduling/domain/permissions/scheduling-access';

/** Who asks, and for which permission. */
interface AskedOfMinistryInput extends AuthorityCaller {
  permission: SchedulingMinistryPermission;
}

export interface DecideParticipationPermissionInput
  extends AskedOfMinistryInput {
  participationId: MinistryParticipationId;
}

export interface DecideShiftPermissionInput extends AskedOfMinistryInput {
  shiftId: ShiftId;
}

/** The owning Ministry a lookup found; null when it found none. */
export interface DecideOwningMinistryInput extends AskedOfMinistryInput {
  ministryId: MinistryId | null;
}

/**
 * A permission over a Shift or a Ministry Participation: Scheduling reads the
 * owning Ministry, then asks the gatekeeper about it.
 */
export interface ISchedulingAuthority {
  decideParticipationPermission(
    input: DecideParticipationPermissionInput,
  ): Promise<AuthorityDecision>;
  decideShiftPermission(
    input: DecideShiftPermissionInput,
  ): Promise<AuthorityDecision>;
}

export interface SchedulingAuthorityDependencies {
  ministryRepository: SchedulingMinistryRepository;
  authorityManager: Pick<
    IAuthorityManager<SchedulingPermissionQuestion>,
    'decidePermission'
  >;
}
