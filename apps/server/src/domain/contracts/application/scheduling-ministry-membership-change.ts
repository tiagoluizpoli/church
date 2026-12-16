import type { SchedulingNotificationRequestSchemas } from '../../scheduling-notification-kinds';
import type { IAvailabilityOpener } from './availability-opener';
import type { IChurchNotifications } from './church-notifications';
import type {
  ApplyMembershipChangeInput,
  MembershipChange,
} from './ministry-membership-change';
import type { MembershipSchedulingRepository } from '@/domain/contracts/infrastructure/membership-scheduling.repository';

export interface SchedulingMinistryMembershipChangeDependencies {
  availabilityOpener: IAvailabilityOpener;
  notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  repository: MembershipSchedulingRepository;
}

/** A transferred end, its change narrowed to the transfer's facts. */
export type TransferredEndInput = ApplyMembershipChangeInput & {
  change: Extract<MembershipChange, { reason: 'transferred' }>;
};
