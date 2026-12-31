import type { WithdrawalCut } from '../../domain/contracts/infrastructure/membership-scheduling.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleMembershipSchedulingRepositoryInput {
  db: AnyDrizzleDb;
}

export interface CutStartInput {
  cut: WithdrawalCut;
}
