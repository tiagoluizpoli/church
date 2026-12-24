import type { FindPlatformSettingInput } from '../../domain/contracts/infrastructure/platform-settings.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleRuntimeConfigurationRepositoryInput {
  db: AnyDrizzleDb;
}

export interface FindRawSettingInput extends FindPlatformSettingInput {
  code: string;
}

export interface FindRawPairInput extends FindPlatformSettingInput {
  codes: [string, string];
}

/** The two raw values in the order of `codes`, each undefined when unset. */
export type RawSettingPair = [unknown, unknown];
