import type { FindPlatformSettingInput } from '../../domain/contracts/infrastructure/platform-settings.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleRuntimeConfigurationRepositoryInput {
  db: AnyDrizzleDb;
}

export interface FindRawSettingInput extends FindPlatformSettingInput {
  code: string;
}
