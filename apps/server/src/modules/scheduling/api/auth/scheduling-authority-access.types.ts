import type { MinistryParticipationId } from '../../domain/branded-ids/ministry-participation-id';
import type { ShiftId } from '../../domain/branded-ids/shift-id';
import type { ISchedulingAuthority } from '../../domain/contracts/application/scheduling-authority';
import type {
  SchedulingMinistryPermission,
  SchedulingPermissionQuestion,
} from '../../domain/permissions/scheduling-access';
import type { PermissionAccessInput } from '@/modules/core/api/auth/permission-access.types';

/** Who asks, and the Scheduling decisions about their Shifts and Participations. */
export interface SchedulingAccessInput
  extends PermissionAccessInput<SchedulingPermissionQuestion> {
  schedulingAuthority: ISchedulingAuthority;
  permission: SchedulingMinistryPermission;
}

export interface AssertShiftScopeInput extends SchedulingAccessInput {
  shiftId: ShiftId;
}

export interface AssertParticipationScopeInput extends SchedulingAccessInput {
  participationId: MinistryParticipationId;
}

export type CreateOwnPermissionHookInput = Pick<
  PermissionAccessInput<SchedulingPermissionQuestion>,
  'authorityGuard'
>;
