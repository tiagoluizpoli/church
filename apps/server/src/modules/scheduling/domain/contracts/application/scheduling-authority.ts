import type { MinistryParticipationId } from '../../branded-ids/ministry-participation-id';
import type { ShiftId } from '../../branded-ids/shift-id';
import type { AuthorityDecision } from '@/modules/core/domain/authority/types';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type {
  AuthorityCaller,
  IAuthorityManager,
} from '@/modules/core/domain/contracts/application/authority-manager';
import type { SchedulingMinistryRepository } from '@/modules/scheduling/domain/contracts/infrastructure/scheduling-ministry.repository';

export interface DecideManageParticipationInput extends AuthorityCaller {
  participationId: MinistryParticipationId;
}

export interface DecideManageShiftInput extends AuthorityCaller {
  shiftId: ShiftId;
}

/** The owning Ministry a lookup found; null when it found none. */
export interface DecideManageOwningMinistryInput extends AuthorityCaller {
  ministryId: MinistryId | null;
}

/**
 * Whether the caller may manage a Shift or a Ministry Participation: Scheduling
 * reads the owning Ministry, then asks Core's `decideAuthority` about it.
 */
export interface ISchedulingAuthority {
  decideManageParticipation(
    input: DecideManageParticipationInput,
  ): Promise<AuthorityDecision>;
  decideManageShift(input: DecideManageShiftInput): Promise<AuthorityDecision>;
}

export interface SchedulingAuthorityDependencies {
  ministryRepository: SchedulingMinistryRepository;
  authorityManager: Pick<IAuthorityManager, 'decideAuthority'>;
}
