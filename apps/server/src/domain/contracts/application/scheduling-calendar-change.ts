import type { IChurchNotifications } from './church-notifications';
import type { IUsualSetupStaffingSeeder } from './usual-setup-staffing-seeder';
import type { MinistryParticipationRepository } from '@/domain/contracts/infrastructure/ministry-participation.repository';
import type { VolunteerRepository } from '@/domain/contracts/infrastructure/volunteer.repository';

export interface SchedulingCalendarChangeDependencies {
  participationRepository: MinistryParticipationRepository;
  staffingSeeder: IUsualSetupStaffingSeeder;
  volunteerRepository: VolunteerRepository;
  notifications: IChurchNotifications;
}
