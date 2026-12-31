import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';

export interface DbElapsedCycleResolverDependencies {
  churchRepository: ChurchRepository;
  cycleRepository: CycleRepository;
}

/** Marks every Church's Cycles past once their last day is over (#1588). */
export interface IElapsedCycleResolver {
  resolveAll(): Promise<void>;
}
