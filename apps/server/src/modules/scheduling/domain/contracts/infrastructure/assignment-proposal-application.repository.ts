import type { Instant } from '@lunalabs/time';
import type { AppliedProposalAddition } from '../../services/scheduling/assignment-proposal.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** One committed Apply and its outcome (ADR 0013). */
export interface AssignmentProposalApplication {
  churchId: ChurchId;
  applicationKey: string;
  cycleId: CycleId;
  ministryId: MinistryId;
  reviewToken: string;
  additions: AppliedProposalAddition[];
  appliedBy: UserId | null;
  appliedAt: Instant;
}

export interface FindAssignmentProposalApplicationInput {
  churchId: ChurchId;
  applicationKey: string;
  tx: TransactionContext;
}

export interface CreateAssignmentProposalApplicationInput {
  application: Omit<AssignmentProposalApplication, 'appliedAt'>;
  tx: TransactionContext;
}

export interface AssignmentProposalApplicationRepository {
  /** Null when this Church has no Apply under that key. */
  find(
    input: FindAssignmentProposalApplicationInput,
  ): Promise<AssignmentProposalApplication | null>;
  create(
    input: CreateAssignmentProposalApplicationInput,
  ): Promise<AssignmentProposalApplication>;
}
