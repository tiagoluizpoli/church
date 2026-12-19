import { addMinutes } from '@lunalabs/time';
import type {
  IRunningTimeBlockReader,
  IsAnyTimeBlockRunningInput,
  ReadWorkingMinutesInput,
  RunningTimeBlockReaderDependencies,
  WorkingMinutesByMinistry,
} from '../domain/contracts/application/running-time-block-reader';
import type { IServedModule } from '../domain/contracts/application/served-module';
import type { ChurchModuleRepository } from '../domain/contracts/infrastructure/church-module.repository';
import type { RunningTimeBlockRepository } from '../domain/contracts/infrastructure/running-time-block.repository';
import { isModuleOn } from '../domain/module-state';
import {
  isTimeBlockRunning,
  widestMinutes,
} from '../domain/services/planning/running-time-block';

/**
 * The running time block check. Which blocks there are and who serves them are
 * Core's; each Module that is on in the Church says its Ministries' Prep and
 * Wrap-up.
 */
export class RunningTimeBlockReader implements IRunningTimeBlockReader {
  private readonly churchModuleRepository: ChurchModuleRepository;
  private readonly runningTimeBlockRepository: RunningTimeBlockRepository;
  private readonly servedModules: IServedModule[];

  constructor({
    churchModuleRepository,
    runningTimeBlockRepository,
    servedModules,
  }: RunningTimeBlockReaderDependencies) {
    this.churchModuleRepository = churchModuleRepository;
    this.runningTimeBlockRepository = runningTimeBlockRepository;
    this.servedModules = servedModules;
  }

  async isAnyRunning({
    churchId,
    at,
    tx,
  }: IsAnyTimeBlockRunningInput): Promise<boolean> {
    const minutesOf = await this.readWorkingMinutes({ churchId, tx });
    // No block outside the widest of all can run, whoever serves it.
    const { prepMinutes, wrapUpMinutes } = widestMinutes(minutesOf.values());
    const blocks = await this.runningTimeBlockRepository.listAround({
      churchId,
      startedBy: addMinutes({ instant: at, minutes: prepMinutes }),
      endedAfter: addMinutes({ instant: at, minutes: -wrapUpMinutes }),
      tx,
    });
    return blocks.some((block) => isTimeBlockRunning({ block, minutesOf, at }));
  }

  private async readWorkingMinutes({
    churchId,
    tx,
  }: ReadWorkingMinutesInput): Promise<WorkingMinutesByMinistry> {
    const modulesOn = await this.churchModuleRepository.listOn({
      churchId,
      tx,
    });
    const ministryIds = await this.runningTimeBlockRepository.listMinistryIds({
      churchId,
      tx,
    });
    const minutesOf: WorkingMinutesByMinistry = new Map();
    for (const served of this.servedModules) {
      if (!isModuleOn({ module: served.module, modulesOn })) continue;
      const answers = await served.listWorkingMinutes({
        churchId,
        ministryIds,
        tx,
      });
      for (const { ministryId, ...minutes } of answers) {
        const known = minutesOf.get(ministryId);
        const all = known ? [known, minutes] : [minutes];
        minutesOf.set(ministryId, widestMinutes(all));
      }
    }
    return minutesOf;
  }
}
