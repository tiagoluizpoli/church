import type {
  ChurchModuleChangedDetails,
  churchModule,
  identityAudit,
} from '@church/db';
import type {
  SaveChurchModuleInput,
  SaveModuleOffInput,
} from '../../domain/contracts/infrastructure/church-module.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleChurchModuleRepositoryInput {
  db: AnyDrizzleDb;
}

export type ChurchModuleRow = typeof churchModule.$inferSelect;

export type ModuleOnRow = Pick<ChurchModuleRow, 'module'>;

export interface WriteChurchModuleInput {
  change: SaveModuleOffInput;
  values: Partial<ChurchModuleRow>;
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
