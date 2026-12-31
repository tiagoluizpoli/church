import type { Instant } from '@lunalabs/time';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** What the Platform Operator changed (spec #1554, section 2). */
export type OperatorActionKind =
  | 'church_provisioned'
  | 'price_set'
  | 'terms_announced'
  | 'bill_waived'
  | 'courtesy_granted'
  | 'courtesy_ended'
  | 'invoice_requested'
  | 'invoice_cancel_requested'
  | 'owner_reassigned';

/** The facts a change touched, as plain values; never a person's data. */
export type OperatorActionFacts = Readonly<Record<string, string | number>>;

/** A copy of the Church the change was made to, with no link to it (P3). */
export interface OperatorActionChurch {
  id: string;
  name: string;
}

export interface RecordOperatorActionInput {
  /**
   * Supply only when a seed pins the identifier. A repeated one is a seed
   * reload and writes nothing.
   */
  id?: string;
  at: Instant;
  /** The configured Platform Operator's User. */
  operatorId: string;
  /** Null for a platform-wide change: a price or a Terms version. */
  church: OperatorActionChurch | null;
  kind: OperatorActionKind;
  /** Trimmed, 1 to 500 characters; never a name, CPF, CNPJ or contact. */
  reason: string;
  before: OperatorActionFacts;
  after: OperatorActionFacts;
  /** The change's own transaction: a record that can't be written undoes it. */
  tx: TransactionContext;
}

export interface FindBillWaivedAtInput {
  billId: string;
  tx: TransactionContext;
}

/** The Operator Action log: append-only, so its one write is the insert. */
export interface OperatorActionRepository {
  record(input: RecordOperatorActionInput): Promise<void>;
  /** When the Bill was waived, from its `bill_waived` record; null with none. */
  findBillWaivedAt(input: FindBillWaivedAtInput): Promise<Instant | null>;
}
