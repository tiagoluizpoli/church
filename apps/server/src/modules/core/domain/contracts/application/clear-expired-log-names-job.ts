import type { AppConfig } from '@church/app-config';
import type { ExpiredLogNameRepository } from '@/modules/core/domain/contracts/infrastructure/expired-log-name.repository';

export interface ClearExpiredLogNamesJobDependencies {
  /** Each Module's logs that name a deleted account. */
  logs: ExpiredLogNameRepository[];
  policy: AppConfig['logNames'];
}
