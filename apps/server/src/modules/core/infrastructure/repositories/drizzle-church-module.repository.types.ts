import type {
  ChurchModuleChangedDetails,
  churchModule,
  identityAudit,
} from '@church/db';
import type { SQL } from 'drizzle-orm';
import type {
  SaveChurchModuleInput,
  SaveModuleOffInput,
  SaveModuleStateInput,
  SaveRetentionMarkInput,
} from '../../domain/contracts/infrastructure/church-module.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleChurchModuleRepositoryInput {
  db: AnyDrizzleDb;
}

export type ChurchModuleRow = typeof churchModule.$inferSelect;

export type ModuleOnRow = Pick<ChurchModuleRow, 'module'>;

export interface WriteChurchModuleInput {
  change: SaveModuleOffInput | SaveModuleStateInput;
  values: Partial<ChurchModuleRow>;
  /** Writes only a row that also meets this; none written is no error. */
  when?: SQL;
}

/** Migration 0135's columns: the only ones a write with no clearance takes (ADR-0029). */
export type ChurchModuleRetentionColumns = Pick<
  ChurchModuleRow,
  | 'retentionFrom'
  | 'retentionDeletionOn'
  | 'retentionFirstQueuedAt'
  | 'retentionLastQueuedAt'
  | 'retentionFirstWarnedAt'
  | 'retentionLastWarnedAt'
  | 'dataDeletedAt'
>;

export interface WriteRetentionInput {
  mark: SaveRetentionMarkInput;
  values: Partial<ChurchModuleRetentionColumns>;
  when?: SQL;
}

export interface WriteChurchModuleAuditInput {
  change: SaveChurchModuleInput;
  action: Extract<
    (typeof identityAudit.$inferInsert)['action'],
    `module_${string}`
  >;
  /** Facts of this step beside the Module. */
  facts?: Pick<ChurchModuleChangedDetails, 'appliesNotBefore' | 'latestAt'>;
}

export interface InstantOfInput {
  date: Date | null;
}
