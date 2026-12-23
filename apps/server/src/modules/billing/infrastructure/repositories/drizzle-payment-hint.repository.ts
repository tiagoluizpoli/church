import {
  bill,
  charge,
  paymentHint,
  pixAutomaticAuthorization,
} from '@church/db';
import { fromDate, toDate } from '@lunalabs/time';
import { and, asc, eq, gt, isNull, or } from 'drizzle-orm';
import type {
  FindChurchOfAuthorizationInput,
  FindChurchOfChargeInput,
  ListUnprocessedHintsInput,
  MarkHintProcessedInput,
  PaymentHintRepository,
  StoredPaymentHint,
  StoreHintInput,
} from '../../domain/contracts/infrastructure/payment-hint.repository';
import type { DrizzlePaymentHintRepositoryInput } from './drizzle-payment-hint.repository.types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzlePaymentHintRepository implements PaymentHintRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzlePaymentHintRepositoryInput) {
    this.db = db;
  }

  async store({
    provider,
    hint,
    churchId,
    receivedAt,
  }: StoreHintInput): Promise<boolean> {
    const { eventId, type, target } = hint;
    const stored = await this.db
      .insert(paymentHint)
      .values({
        provider,
        eventId,
        type,
        chargeReference: target.kind === 'charge' ? target.chargeId : null,
        authorizationReference:
          target.kind === 'authorization' ? target.authorizationId : null,
        churchId,
        receivedAt: toDate({ instant: receivedAt }),
      })
      .onConflictDoNothing({
        target: [paymentHint.provider, paymentHint.eventId],
      })
      .returning({ id: paymentHint.id });
    return stored.length > 0;
  }

  async findChurchOfCharge({
    provider,
    reference,
  }: FindChurchOfChargeInput): Promise<ChurchId | null> {
    // list-order: one charge per provider and reference (unique key)
    const [row] = await this.db
      .select({ churchId: bill.churchId })
      .from(charge)
      .innerJoin(bill, eq(bill.id, charge.billId))
      .where(
        and(eq(charge.provider, provider), eq(charge.reference, reference)),
      );
    const churchId = row?.churchId ?? null;
    return churchId === null ? null : ChurchId.from(churchId);
  }

  async findChurchOfAuthorization({
    provider,
    reference,
  }: FindChurchOfAuthorizationInput): Promise<ChurchId | null> {
    // list-order: one authorization per provider and reference (unique key)
    const [row] = await this.db
      .select({ churchId: pixAutomaticAuthorization.churchId })
      .from(pixAutomaticAuthorization)
      .where(
        and(
          eq(pixAutomaticAuthorization.provider, provider),
          eq(pixAutomaticAuthorization.reference, reference),
        ),
      );
    return row ? ChurchId.from(row.churchId) : null;
  }

  async listUnprocessed({
    provider,
    limit,
    after,
  }: ListUnprocessedHintsInput): Promise<StoredPaymentHint[]> {
    const afterCursor = after
      ? or(
          gt(paymentHint.receivedAt, toDate({ instant: after.receivedAt })),
          and(
            eq(paymentHint.receivedAt, toDate({ instant: after.receivedAt })),
            gt(paymentHint.id, after.id),
          ),
        )
      : undefined;
    const rows = await this.db
      .select({
        id: paymentHint.id,
        receivedAt: paymentHint.receivedAt,
        chargeReference: paymentHint.chargeReference,
        authorizationReference: paymentHint.authorizationReference,
      })
      .from(paymentHint)
      .where(
        and(
          eq(paymentHint.provider, provider),
          isNull(paymentHint.processedAt),
          afterCursor,
        ),
      )
      .orderBy(asc(paymentHint.receivedAt), asc(paymentHint.id))
      .limit(limit);
    // The table's check holds exactly one of the two references.
    return rows.map(
      ({ id, receivedAt, chargeReference, authorizationReference }) => ({
        id,
        receivedAt: fromDate({ date: receivedAt }),
        target:
          chargeReference !== null
            ? { kind: 'charge' as const, chargeId: chargeReference }
            : {
                kind: 'authorization' as const,
                authorizationId: authorizationReference ?? '',
              },
      }),
    );
  }

  async markProcessed({ id, at }: MarkHintProcessedInput): Promise<void> {
    await this.db
      .update(paymentHint)
      .set({ processedAt: toDate({ instant: at }) })
      .where(eq(paymentHint.id, id));
  }
}
