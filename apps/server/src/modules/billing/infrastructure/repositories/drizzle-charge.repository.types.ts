import type { charge } from '@church/db';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleChargeRepositoryInput {
  db: AnyDrizzleDb;
}

/** A `charge` row as the repository reads it. */
export type ChargeRow = Pick<
  typeof charge.$inferSelect,
  | 'id'
  | 'billId'
  | 'provider'
  | 'reference'
  | 'kind'
  | 'authorizationId'
  | 'state'
>;

export interface ChargeRowInput {
  row: ChargeRow;
}

/** A Bill read as chargeable, with its Church's time zone. */
export interface ChargeableBillRow {
  billId: string;
  churchId: string | null;
  totalCentavos: number;
  dueOn: Date;
  timeZone: string;
  payerName: string | null;
  payerDocument: string | null;
}

export interface ChargeableBillRowInput {
  row: ChargeableBillRow;
}

export interface ChargeableWhereInput {
  db: AnyDrizzleDb;
  minimumChargeCents: number;
}
