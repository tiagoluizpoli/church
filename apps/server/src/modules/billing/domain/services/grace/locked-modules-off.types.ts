import type { CalendarDay, Instant } from '@lunalabs/time';
import type { ChurchModule } from '@/modules/core/domain/entities/church-module';

export interface LockedModulesOffOnInput {
  modules: readonly ChurchModule[];
  at: Instant;
  /** Today in the Church's time zone. */
  today: CalendarDay;
}
