import { NotFoundError } from '@lunalabs/building-blocks';
import { compareInstants, now } from '@lunalabs/time';
import type {
  DbMinistrySchedulingManagerDependencies,
  GetMinistrySchedulingInput,
  IMinistrySchedulingManager,
  MinistrySchedulingView,
  MinistrySchedulingViewInput,
  StoppingAfter,
  ToMinistrySchedulingViewInput,
  UpdateMinistrySchedulingInput,
} from '../domain/contracts/application/ministry-scheduling-manager';
import type { MinistrySchedulingSettingsRepository } from '../domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import { assertUsesScheduling } from './scheduling-use-guard';
import type {
  MinistryRepository,
  ParticipationCycle,
} from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** The Cycles still to finish, the first to end first, and when the last one does. */
function stoppingAfter({
  underWay,
}: Pick<ToMinistrySchedulingViewInput, 'underWay'>): StoppingAfter {
  // list-order: by last end here; the archive blockers read this list by name.
  const byEnd = underWay.toSorted((left, right) =>
    compareInstants({ left: left.lastEnd, right: right.lastEnd }),
  );
  return {
    lastEnd: (byEnd.at(-1) as ParticipationCycle).lastEnd,
    cycleNames: byEnd.map(({ cycleName }) => cycleName),
  };
}

/** Stopping while a stop is asked for and work is under way; stopped after. */
function toMinistrySchedulingView({
  part: { stopRequestedAt, prepMinutes, wrapUpMinutes },
  underWay,
}: ToMinistrySchedulingViewInput): MinistrySchedulingView {
  const stopWouldWait = underWay.length > 0;
  const stoppedState = stopWouldWait ? 'stopping' : 'stopped';
  // One answer, before and after the stop is asked for.
  const endsAfter = stopWouldWait ? stoppingAfter({ underWay }) : null;
  return {
    state: stopRequestedAt === null ? 'serving' : stoppedState,
    stopWouldWait,
    stopWouldEndAfter: stopRequestedAt === null ? endsAfter : null,
    stoppingAfter: stopRequestedAt === null ? null : endsAfter,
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
    const { churchId, ministryId, serving, prepMinutes, wrapUpMinutes } = input;
    const savesMinutes =
      prepMinutes !== undefined || wrapUpMinutes !== undefined;
    return this.unitOfWork.run(async (tx) => {
      // A stopped Ministry keeps its minutes; turning it on may bring new ones.
      if (savesMinutes && serving !== true) {
        await this.ministryRepository.lockActive({
          churchId,
          ministryId,
          strength: 'update',
          tx,
        });
        await assertUsesScheduling({
          churchId,
          ministryId,
          ministryRepository: this.ministryRepository,
          ministrySchedulingSettingsRepository:
            this.ministrySchedulingSettingsRepository,
          tx,
        });
      }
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
    return toMinistrySchedulingView({ part, underWay });
  }
}
