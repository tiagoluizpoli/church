import type { MinistrySchedulingSettingsRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-scheduling-settings.repository';

export interface SchedulingServedModuleDependencies {
  repository: MinistrySchedulingSettingsRepository;
}
