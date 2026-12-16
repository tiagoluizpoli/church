import { now, today } from '@lunalabs/time';
import type {
  DbElapsedCycleResolverDependencies,
  IElapsedCycleResolver,
} from '@/modules/core/domain/contracts/application/elapsed-cycle-resolver';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';

export class DbElapsedCycleResolver implements IElapsedCycleResolver {
  private readonly churchRepository: ChurchRepository;
  private readonly cycleRepository: CycleRepository;

  constructor({
    churchRepository,
    cycleRepository,
  }: DbElapsedCycleResolverDependencies) {
    this.churchRepository = churchRepository;
    this.cycleRepository = cycleRepository;
  }

  async resolveAll(): Promise<void> {
    const instant = now();
    const timeZones = await this.churchRepository.listTimeZones();
    for (const timeZone of timeZones) {
      const day = today({ instant, timeZone });
      await this.cycleRepository.resolveElapsedInTimeZone({
        timeZone,
        today: day,
      });
    }
  }
}
