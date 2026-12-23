import type { TenancyWriter } from '@church/db';
import type { Instant } from '@lunalabs/time';
import type { OffModuleRecord } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type {
  ModuleRetentionMarks,
  RetentionWarning,
} from '@/modules/core/domain/entities/church-module';

export interface RetentionStatusInput {
  db: TenancyWriter;
  /** The instant the rule is asked at: now, but for tests. */
  at: Instant;
}

export interface DescribeOneInput {
  db: TenancyWriter;
  candidate: OffModuleRecord;
  months: number;
  paused: boolean;
  at: Instant;
}

export interface WarningLineInput {
  db: TenancyWriter;
  candidate: OffModuleRecord;
  warning: RetentionWarning;
  /** The marks that count for this time off, as the rule reads them. */
  marks: ModuleRetentionMarks;
}

export interface TableRowCount extends Record<string, unknown> {
  rows: number;
}
