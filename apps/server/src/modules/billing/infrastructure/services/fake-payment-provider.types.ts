import type { fakeProviderAuthorization, fakeProviderCharge } from '@church/db';
import type {
  FakeAuthorizationEventType,
  FakePaymentEventType,
  FakePaymentPolicy,
} from '@/modules/billing/domain/contracts/infrastructure/fake-payment-provider';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DbFakePaymentProviderInput {
  db: AnyDrizzleDb;
  policy: FakePaymentPolicy;
}

export type FakeChargeRow = typeof fakeProviderCharge.$inferSelect;

export type FakeChargeStatus = FakeChargeRow['status'];

export type FakeChargeUpdate = Partial<typeof fakeProviderCharge.$inferInsert>;

export interface FakeChargeRowInput {
  row: FakeChargeRow;
}

export interface FakeTransitionInput {
  chargeId: string;
  /** The states the charge may be in for the change. */
  from: FakeChargeStatus[];
  set: FakeChargeUpdate;
  type: FakePaymentEventType;
}

export interface FakeCursorInput {
  cursor: string;
}

/** Where a page of changed charges ends. */
export interface FakeCursor {
  changedAt: Date;
  id: string;
}

export interface FakeIdInput {
  value: string;
}

export type FakeAuthorizationRow =
  typeof fakeProviderAuthorization.$inferSelect;

export type FakeAuthorizationStatus = FakeAuthorizationRow['status'];

export type FakeInstructionStatus = NonNullable<
  FakeChargeRow['instructionStatus']
>;

export interface FakeAuthorizationRowInput {
  row: FakeAuthorizationRow;
}

export interface FakeAuthorizationTransitionInput {
  authorizationId: string;
  /** The states the authorization may be in for the change. */
  from: FakeAuthorizationStatus[];
  to: FakeAuthorizationStatus;
  type: FakeAuthorizationEventType;
}

export interface FakeInstructionTransitionInput {
  chargeId: string;
  /** The states a payable charge's instruction may be in for the change. */
  from: FakeInstructionStatus[];
  set: FakeChargeUpdate;
  type: FakePaymentEventType;
}

export interface FakeAmountInput {
  cents: number;
}
