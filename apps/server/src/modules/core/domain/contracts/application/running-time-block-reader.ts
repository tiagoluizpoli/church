import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { WorkingMinutes } from '../../services/planning/running-time-block.types';
import type { IServedModule } from './served-module';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { RunningTimeBlockRepository } from '@/modules/core/domain/contracts/infrastructure/running-time-block.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface IsAnyTimeBlockRunningInput {
  churchId: ChurchId;
  at: Instant;
  tx: TransactionContext;
}

export type ReadWorkingMinutesInput = Omit<IsAnyTimeBlockRunningInput, 'at'>;

export type WorkingMinutesByMinistry = Map<MinistryId, WorkingMinutes>;

/** Does a time block run in a Church at an instant? Blocks are read as they are now. */
export interface IRunningTimeBlockReader {
  isAnyRunning(input: IsAnyTimeBlockRunningInput): Promise<boolean>;
}

export interface RunningTimeBlockReaderDependencies {
  churchModuleRepository: ChurchModuleRepository;
  runningTimeBlockRepository: RunningTimeBlockRepository;
  servedModules: IServedModule[];
}
