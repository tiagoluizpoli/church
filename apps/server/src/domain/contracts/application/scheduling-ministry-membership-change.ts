import type { IAvailabilityOpener } from './availability-opener';
import type { IChurchNotifications } from './church-notifications';
import type { MembershipSchedulingRepository } from '@/domain/contracts/infrastructure/membership-scheduling.repository';

export interface SchedulingMinistryMembershipChangeDependencies {
  availabilityOpener: IAvailabilityOpener;
  notifications: IChurchNotifications;
  repository: MembershipSchedulingRepository;
}
