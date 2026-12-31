import type { SQL, SQLWrapper } from 'drizzle-orm';
import type { SchedulePair } from '../../domain/contracts/infrastructure/ministry-participation.repository';
import type { ScheduleStage } from '../../domain/entities/ministry-participation';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface StepCaseInput {
  step: SQLWrapper;
  literalOf: (stage: ScheduleStage) => string;
}

export interface InSchedulesInput {
  ministryColumn: SQLWrapper;
  cycleColumn: SQLWrapper;
  schedules: SchedulePair[];
}

export interface ListKey {
  column: SQLWrapper;
  value: unknown;
  descending?: boolean;
}

export interface AfterPositionInput {
  /** The list order's keys, most significant first. */
  keys: ListKey[];
}

export interface OpenSwapRequestCountsInput {
  churchId: ChurchId;
  /** Which Ministry Participations count. */
  within: SQL;
  cycleIds?: CycleId[];
  tx?: TransactionContext;
}

export interface RequirementStaffingScopeInput {
  churchId: ChurchId;
  /** What the caller may see, on the Ministry Participation or its Ministry. */
  visible: SQL;
}

export interface DrizzleMinistryParticipationRepositoryInput {
  db: AnyDrizzleDb;
}
