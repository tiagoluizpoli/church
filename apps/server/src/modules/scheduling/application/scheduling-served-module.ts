import type { SchedulingServedModuleDependencies } from '../domain/contracts/application/scheduling-served-module';
import type { MinistrySchedulingSettingsRepository } from '../domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import { SCHEDULING_MODULE } from '../domain/scheduling-module';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type {
  IServedModule,
  ListHeldCyclesInput,
  ListServingMinistriesInput,
  ListWorkingMinutesInput,
  MinistryCreatedInput,
} from '@/modules/core/domain/contracts/application/served-module';
import type { MinistryWorkingMinutes } from '@/modules/core/domain/services/planning/running-time-block.types';

/** A Ministry created from now on serves Volunteer Scheduling. */
export const SCHEDULING_SERVES_NEW_MINISTRIES = true;

/** Scheduling's part of every Ministry: written when the Ministry is created, read for serving. */
export class SchedulingServedModule implements IServedModule {
  readonly module = SCHEDULING_MODULE;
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

  listHeldCycles(input: ListHeldCyclesInput): Promise<CycleId[]> {
    return this.repository.listUnavailabilityCycles(input);
  }

  listWorkingMinutes(
    input: ListWorkingMinutesInput,
  ): Promise<MinistryWorkingMinutes[]> {
    return this.repository.listWorkingMinutes(input);
  }
}
