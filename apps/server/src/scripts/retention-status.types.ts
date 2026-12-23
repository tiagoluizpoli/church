import type { TenancyWriter } from '@church/db';
import type { Instant } from '@lunalabs/time';
import type { OffModuleRecord } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { RetentionWarning } from '@/modules/core/domain/services/retention/retention-rule.types';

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
  /** A longer period dropped the stored marks: they count for nothing. */
  dropped: boolean;
}
