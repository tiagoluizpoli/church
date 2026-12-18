import type { SchedulingServedModuleDependencies } from '../domain/contracts/application/scheduling-served-module';
import type { MinistrySchedulingSettingsRepository } from '../domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type {
  IServedModule,
  ListServingMinistriesInput,
  MinistryCreatedInput,
} from '@/modules/core/domain/contracts/application/served-module';

/** A Ministry created from now on serves Volunteer Scheduling. */
export const SCHEDULING_SERVES_NEW_MINISTRIES = true;

/** Scheduling's part of every Ministry: written when the Ministry is created, read for serving. */
export class SchedulingServedModule implements IServedModule {
  private readonly repository: MinistrySchedulingSettingsRepository;

  constructor({ repository }: SchedulingServedModuleDependencies) {
    this.repository = repository;
  }

  onMinistryCreated({
    churchId,
    ministryId,
    tx,
  }: MinistryCreatedInput): Promise<void> {
    return this.repository.createPart({
      churchId,
      ministryId,
      serving: SCHEDULING_SERVES_NEW_MINISTRIES,
      tx,
    });
  }

  listServingMinistries(
    input: ListServingMinistriesInput,
  ): Promise<MinistryId[]> {
    return this.repository.listServing(input);
  }
}
