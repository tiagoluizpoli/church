import type { EventAddedInput } from './calendar-change';
import type { IChurchNotifications } from './church-notifications';
import type { IChurchRecipients } from './church-recipients';
import type { IUsualSetupStaffingSeeder } from './usual-setup-staffing-seeder';
import type { UserId } from '@/domain/branded-ids';
import type { ChurchRepository } from '@/domain/contracts/infrastructure/church.repository';
import type {
  MinistryParticipationRepository,
  SeededMinistry,
} from '@/domain/contracts/infrastructure/ministry-participation.repository';
import type { ShiftRepository } from '@/domain/contracts/infrastructure/shift.repository';
import type { VolunteerRepository } from '@/domain/contracts/infrastructure/volunteer.repository';

export interface SchedulingCalendarChangeDependencies {
  participationRepository: MinistryParticipationRepository;
  staffingSeeder: IUsualSetupStaffingSeeder;
  volunteerRepository: VolunteerRepository;
  notifications: IChurchNotifications;
  shiftRepository: ShiftRepository;
  churchRepository: ChurchRepository;
  recipients: IChurchRecipients;
}

export interface EnqueueEventAddedInput extends EventAddedInput {
  actingUserId: UserId;
  ministries: SeededMinistry[];
}
