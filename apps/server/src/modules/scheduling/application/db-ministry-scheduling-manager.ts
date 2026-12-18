import { NotFoundError } from '@lunalabs/building-blocks';
import { now } from '@lunalabs/time';
import type {
  DbMinistrySchedulingManagerDependencies,
  GetMinistrySchedulingInput,
  IMinistrySchedulingManager,
  MinistrySchedulingView,
  MinistrySchedulingViewInput,
  ToMinistrySchedulingViewInput,
  UpdateMinistrySchedulingInput,
} from '../domain/contracts/application/ministry-scheduling-manager';
import type { MinistrySchedulingSettingsRepository } from '../domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** Stopping while a stop is asked for and work is under way; stopped after. */
function toMinistrySchedulingView({
  part: { stopRequestedAt, prepMinutes, wrapUpMinutes },
  stopWouldWait,
}: ToMinistrySchedulingViewInput): MinistrySchedulingView {
  const stoppedState = stopWouldWait ? 'stopping' : 'stopped';
  return {
    state: stopRequestedAt === null ? 'serving' : stoppedState,
    stopWouldWait,
    prepMinutes,
    wrapUpMinutes,
  };
}

export class DbMinistrySchedulingManager implements IMinistrySchedulingManager {
  private readonly ministryRepository: MinistryRepository;
  private readonly ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;
  private readonly unitOfWork: UnitOfWork;

  constructor({
    ministryRepository,
    ministrySchedulingSettingsRepository,
    unitOfWork,
  }: DbMinistrySchedulingManagerDependencies) {
    this.ministryRepository = ministryRepository;
    this.ministrySchedulingSettingsRepository =
      ministrySchedulingSettingsRepository;
    this.unitOfWork = unitOfWork;
  }

  getMinistryScheduling(
    input: GetMinistrySchedulingInput,
  ): Promise<MinistrySchedulingView> {
    return this.unitOfWork.run(async (tx) => {
      const part = await this.ministrySchedulingSettingsRepository.getPart({
        ...input,
        tx,
      });
      if (!part)
        throw new NotFoundError(`Ministry not found: ${input.ministryId}`);
      return this.toView({ ...input, part, tx });
    });
  }

  updateMinistryScheduling(
    input: UpdateMinistrySchedulingInput,
  ): Promise<MinistrySchedulingView> {
    return this.unitOfWork.run(async (tx) => {
      const part = await this.ministrySchedulingSettingsRepository.savePart({
        ...input,
        tx,
      });
      if (!part)
        throw new NotFoundError(`Ministry not found: ${input.ministryId}`);
      return this.toView({ ...input, part, tx });
    });
  }

  /** Work under way is the archive rule's: one query for both. */
  private async toView({
    churchId,
    ministryId,
    part,
    tx,
  }: MinistrySchedulingViewInput): Promise<MinistrySchedulingView> {
    const underWay =
      await this.ministryRepository.listUnendedParticipationCycles({
        churchId,
        ministryId,
        now: now(),
        tx,
      });
    return toMinistrySchedulingView({
      part,
      stopWouldWait: underWay.length > 0,
    });
  }
}
