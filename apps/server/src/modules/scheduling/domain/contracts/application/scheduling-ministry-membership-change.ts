import type { SchedulingNotificationRequestSchemas } from '../../scheduling-notification-kinds';
import type { IAvailabilityOpener } from './availability-opener';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type {
  ApplyMembershipChangeInput,
  MembershipChange,
} from '@/modules/core/domain/contracts/application/ministry-membership-change';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { MembershipSchedulingRepository } from '@/modules/scheduling/domain/contracts/infrastructure/membership-scheduling.repository';

export interface SchedulingMinistryMembershipChangeDependencies {
  availabilityOpener: IAvailabilityOpener;
  notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  repository: MembershipSchedulingRepository;
  /** Under the Lock (spec #1552) the added notice asks for no availability answer. */
  churchModuleRepository: Pick<ChurchModuleRepository, 'list'>;
}

/** A transferred end, its change narrowed to the transfer's facts. */
export type TransferredEndInput = ApplyMembershipChangeInput & {
  change: Extract<MembershipChange, { reason: 'transferred' }>;
};
