import { now, parseTimeOfDay, toDate, today, toInstant } from '@church/time';
import type {
  DbElapsedCycleResolverDependencies,
  IElapsedCycleResolver,
} from '@/domain/contracts/application/elapsed-cycle-resolver';
import type { ChurchRepository } from '@/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/domain/contracts/infrastructure/cycle.repository';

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
    const midnight = parseTimeOfDay({ value: '00:00' });
    const timeZones = await this.churchRepository.listTimeZones();
    for (const timeZone of timeZones) {
      const day = today({ instant, timeZone });
      // The repository compares date columns, read at UTC midnight.
      const dayStart = toInstant({ day, time: midnight, timeZone: 'UTC' });
      await this.cycleRepository.resolveElapsedInTimeZone({
        timeZone,
        today: toDate({ instant: dayStart }),
      });
    }
  }
}
