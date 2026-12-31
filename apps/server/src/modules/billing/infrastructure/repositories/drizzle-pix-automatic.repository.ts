import { bill, charge, church, pixAutomaticAuthorization } from '@church/db';
import { fromDateColumn, toDate } from '@lunalabs/time';
import { and, asc, desc, eq, gt, inArray, isNotNull } from 'drizzle-orm';
import type { StoredCharge } from '../../domain/contracts/infrastructure/charge.repository';
import type {
  FindAuthorizationInput,
  FindLatestAuthorizationInput,
  FindLiveAuthorizationInput,
  FindUnpaidBillInput,
  HasCancelledPixAutomaticChargeInput,
  LatestStoredAuthorization,
  LinkChargeInput,
  ListChargesOfAuthorizationInput,
  ListLiveAuthorizationsInput,
  ListPayablePixAutomaticChargesInput,
  LiveAuthorizationState,
  PayablePixAutomaticCharge,
  PixAutomaticRepository,
  RecordFailedAttemptsInput,
  SaveAuthorizationInput,
  SetAuthorizationStateInput,
  StoredAuthorization,
  UnpaidChurchBill,
} from '../../domain/contracts/infrastructure/pix-automatic.repository';
import type {
  AuthorizationRowInput,
  DrizzlePixAutomaticRepositoryInput,
} from './drizzle-pix-automatic.repository.types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const LIVE_STATES = ['pending', 'active'] as const;

const AUTHORIZATION_COLUMNS = {
  id: pixAutomaticAuthorization.id,
  churchId: pixAutomaticAuthorization.churchId,
  provider: pixAutomaticAuthorization.provider,
  reference: pixAutomaticAuthorization.reference,
  state: pixAutomaticAuthorization.state,
};

const CHARGE_COLUMNS = {
  id: charge.id,
  billId: charge.billId,
  provider: charge.provider,
  reference: charge.reference,
  kind: charge.kind,
  authorizationId: charge.authorizationId,
  state: charge.state,
};

function authorizationOf({ row }: AuthorizationRowInput): StoredAuthorization {
  return { ...row, churchId: ChurchId.from(row.churchId) };
}

/**
 * Every query here reads columns of more than one table through real joins,
 * never a subquery in a select list: Drizzle 0.45.2 drops the table names
 * there, so a correlated column would resolve to the wrong table.
 */
export class DrizzlePixAutomaticRepository implements PixAutomaticRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzlePixAutomaticRepositoryInput) {
    this.db = db;
  }

  async findLiveAuthorization({
    churchId,
    provider,
    tx,
  }: FindLiveAuthorizationInput): Promise<StoredAuthorization | null> {
    // list-order: at most one live per Church (the partial unique index)
    const [row] = await getClient({ db: this.db, tx })
      .select(AUTHORIZATION_COLUMNS)
      .from(pixAutomaticAuthorization)
      .where(
        and(
          eq(pixAutomaticAuthorization.churchId, churchId),
          eq(pixAutomaticAuthorization.provider, provider),
          inArray(pixAutomaticAuthorization.state, [...LIVE_STATES]),
        ),
      );
    return row ? authorizationOf({ row }) : null;
  }

  async findAuthorization({
    provider,
    reference,
    tx,
  }: FindAuthorizationInput): Promise<StoredAuthorization | null> {
    // list-order: one authorization per provider and reference (unique key)
    const [row] = await getClient({ db: this.db, tx })
      .select(AUTHORIZATION_COLUMNS)
      .from(pixAutomaticAuthorization)
      .where(
        and(
          eq(pixAutomaticAuthorization.provider, provider),
          eq(pixAutomaticAuthorization.reference, reference),
        ),
      );
    return row ? authorizationOf({ row }) : null;
  }

  async findLatestAuthorization({
    churchId,
    provider,
  }: FindLatestAuthorizationInput): Promise<LatestStoredAuthorization | null> {
    const table = pixAutomaticAuthorization;
    const [row] = await this.db
      .select({ state: table.state, activatedAt: table.activatedAt })
      .from(table)
      .where(and(eq(table.churchId, churchId), eq(table.provider, provider)))
      .orderBy(desc(table.createdAt), desc(table.id))
      .limit(1);
    if (!row) return null;
    const { state, activatedAt } = row;
    return { state, wasActive: activatedAt !== null };
  }

  async saveAuthorization({
    churchId,
    provider,
    reference,
    state,
    createdAt,
    tx,
  }: SaveAuthorizationInput): Promise<StoredAuthorization> {
    const at = toDate({ instant: createdAt });
    const live = state === 'pending' || state === 'active';
    await getClient({ db: this.db, tx })
      .insert(pixAutomaticAuthorization)
      .values({
        churchId,
        provider,
        reference,
        state,
        createdAt: at,
        activatedAt: state === 'active' ? at : null,
        endedAt: live ? null : at,
      })
      .onConflictDoNothing({
        target: [
          pixAutomaticAuthorization.provider,
          pixAutomaticAuthorization.reference,
        ],
      });
    const saved = await this.findAuthorization({ provider, reference, tx });
    if (!saved) throw new Error(`Authorization ${reference} was not saved.`);
    return saved;
  }

  async setAuthorizationState({
    authorizationId,
    state,
    at,
    tx,
  }: SetAuthorizationStateInput): Promise<LiveAuthorizationState | null> {
    const when = toDate({ instant: at });
    const table = pixAutomaticAuthorization;
    const client = getClient({ db: this.db, tx });
    // An ended authorization stays as it ended; pending only comes first.
    if (state === 'pending') return null;
    if (state === 'active') {
      const [activated] = await client
        .update(table)
        .set({ state, activatedAt: when })
        .where(and(eq(table.id, authorizationId), eq(table.state, 'pending')))
        .returning({ id: table.id });
      return activated ? 'pending' : null;
    }
    // An end leaves `activated_at` as it was: set only if it had been active.
    const [ended] = await client
      .update(table)
      .set({ state, endedAt: when })
      .where(
        and(
          eq(table.id, authorizationId),
          inArray(table.state, [...LIVE_STATES]),
        ),
      )
      .returning({ activatedAt: table.activatedAt });
    if (!ended) return null;
    return ended.activatedAt === null ? 'pending' : 'active';
  }

  async listLiveAuthorizations({
    provider,
    limit,
    after,
  }: ListLiveAuthorizationsInput): Promise<StoredAuthorization[]> {
    const rows = await this.db
      .select(AUTHORIZATION_COLUMNS)
      .from(pixAutomaticAuthorization)
      .where(
        and(
          eq(pixAutomaticAuthorization.provider, provider),
          inArray(pixAutomaticAuthorization.state, [...LIVE_STATES]),
          after ? gt(pixAutomaticAuthorization.id, after) : undefined,
        ),
      )
      .orderBy(asc(pixAutomaticAuthorization.id))
      .limit(limit);
    return rows.map((row) => authorizationOf({ row }));
  }

  async listPayablePixAutomaticCharges({
    provider,
    limit,
    after,
  }: ListPayablePixAutomaticChargesInput): Promise<
    PayablePixAutomaticCharge[]
  > {
    const rows = await this.db
      .select({
        ...CHARGE_COLUMNS,
        churchId: bill.churchId,
        dueOn: bill.dueOn,
        timeZone: church.timezone,
        failedAttempts: charge.failedAttempts,
        authorizationState: pixAutomaticAuthorization.state,
      })
      .from(charge)
      .innerJoin(bill, eq(bill.id, charge.billId))
      .innerJoin(church, eq(church.id, bill.churchId))
      .innerJoin(
        pixAutomaticAuthorization,
        eq(pixAutomaticAuthorization.id, charge.authorizationId),
      )
      .where(
        and(
          eq(charge.provider, provider),
          eq(charge.kind, 'pix-automatic'),
          eq(charge.state, 'payable'),
          isNotNull(bill.churchId),
          after ? gt(charge.id, after) : undefined,
        ),
      )
      .orderBy(asc(charge.id))
      .limit(limit);
    return rows.map(
      ({
        churchId,
        dueOn,
        timeZone,
        failedAttempts,
        authorizationState,
        ...stored
      }) => {
        if (churchId === null) {
          throw new Error(`Charge ${stored.id} was read without its Church.`);
        }
        return {
          charge: stored,
          churchId: ChurchId.from(churchId),
          dueOn: fromDateColumn({ date: dueOn }),
          timeZone,
          failedAttempts,
          authorizationState,
        };
      },
    );
  }

  async listPayableChargesOfAuthorization({
    authorizationId,
  }: ListChargesOfAuthorizationInput): Promise<StoredCharge[]> {
    return await this.db
      .select(CHARGE_COLUMNS)
      .from(charge)
      .where(
        and(
          eq(charge.authorizationId, authorizationId),
          eq(charge.state, 'payable'),
        ),
      )
      .orderBy(asc(charge.id));
  }

  async hasCancelledPixAutomaticCharge({
    billId,
    tx,
  }: HasCancelledPixAutomaticChargeInput): Promise<boolean> {
    // list-order: any one row answers
    const [row] = await getClient({ db: this.db, tx })
      .select({ id: charge.id })
      .from(charge)
      .where(
        and(
          eq(charge.billId, billId),
          eq(charge.kind, 'pix-automatic'),
          eq(charge.state, 'cancelled'),
        ),
      )
      .limit(1);
    return row !== undefined;
  }

  async recordFailedAttempts({
    chargeId,
    from,
    to,
    tx,
  }: RecordFailedAttemptsInput): Promise<boolean> {
    const changed = await getClient({ db: this.db, tx })
      .update(charge)
      .set({ failedAttempts: to })
      .where(and(eq(charge.id, chargeId), eq(charge.failedAttempts, from)))
      .returning({ id: charge.id });
    return changed.length > 0;
  }

  async linkCharge({
    provider,
    reference,
    authorizationId,
    tx,
  }: LinkChargeInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(charge)
      .set({ kind: 'pix-automatic', authorizationId })
      .where(
        and(eq(charge.provider, provider), eq(charge.reference, reference)),
      );
  }

  async findUnpaidBill({
    churchId,
  }: FindUnpaidBillInput): Promise<UnpaidChurchBill | null> {
    const [row] = await this.db
      .select({
        billId: bill.id,
        totalCentavos: bill.totalCentavos,
        timeZone: church.timezone,
      })
      .from(bill)
      .innerJoin(church, eq(church.id, bill.churchId))
      .where(and(eq(bill.churchId, churchId), eq(bill.status, 'unpaid')))
      .orderBy(desc(bill.month), desc(bill.id))
      .limit(1);
    return row ?? null;
  }
}
