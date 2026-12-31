import {
  bill,
  billedMonth,
  charge,
  PAYMENT_PROVIDERS,
  paymentHint,
  pixAutomaticAuthorization,
  providerCleanUp,
  providerCustomer,
} from '@church/db';
import { toDate } from '@lunalabs/time';
import { and, asc, eq, gt, inArray, or } from 'drizzle-orm';
import type {
  DeleteChurchBillingInput,
  ListCleanUpsInput,
  ProviderCleanUp,
  ProviderCleanUpRepository,
  QueueCleanUpInput,
  RemoveCleanUpInput,
} from '../../domain/contracts/infrastructure/provider-clean-up.repository';
import type { DrizzleProviderCleanUpRepositoryInput } from './drizzle-provider-clean-up.repository.types';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** A Bill of R$ 0 goes with its Church; one with an amount stays (Q24). */
const NOTHING_BILLED = 0;

export class DrizzleProviderCleanUpRepository
  implements ProviderCleanUpRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleProviderCleanUpRepositoryInput) {
    this.db = db;
  }

  async deleteChurchBilling({
    churchId,
    provider,
    at,
    tx,
  }: DeleteChurchBillingInput): Promise<void> {
    const client = getClient({ db: this.db, tx });
    // A hint stored before its charge or authorization was has no Church:
    // the reference it names is the Church's all the same.
    // list-order: a set, read only to name the hints that go
    const charges = await client
      .select({ provider: charge.provider, reference: charge.reference })
      .from(charge)
      .innerJoin(bill, eq(bill.id, charge.billId))
      .where(eq(bill.churchId, churchId));
    // list-order: a set, read only to name the hints that go
    const authorizationRows = await client
      .select({
        provider: pixAutomaticAuthorization.provider,
        reference: pixAutomaticAuthorization.reference,
      })
      .from(pixAutomaticAuthorization)
      .where(eq(pixAutomaticAuthorization.churchId, churchId));
    const named = PAYMENT_PROVIDERS.flatMap((owner) => {
      const chargeReferences = charges
        .filter((row) => row.provider === owner)
        .map((row) => row.reference);
      const authorizationReferences = authorizationRows
        .filter((row) => row.provider === owner)
        .map((row) => row.reference);
      return [
        and(
          eq(paymentHint.provider, owner),
          inArray(paymentHint.chargeReference, chargeReferences),
        ),
        and(
          eq(paymentHint.provider, owner),
          inArray(paymentHint.authorizationReference, authorizationReferences),
        ),
      ];
    });
    await client
      .delete(paymentHint)
      .where(or(eq(paymentHint.churchId, churchId), ...named));
    // A Billed month holds its Bill (RESTRICT): the rows go before the R$ 0 Bills.
    await client.delete(billedMonth).where(eq(billedMonth.churchId, churchId));
    await client
      .delete(bill)
      .where(
        and(
          eq(bill.churchId, churchId),
          eq(bill.totalCentavos, NOTHING_BILLED),
        ),
      );
    // A live authorization would go on charging with no Church behind it:
    // it is cancelled at the provider after the commit. An ended one goes
    // with the Church.
    const authorizations = await client
      .delete(pixAutomaticAuthorization)
      .where(
        and(
          eq(pixAutomaticAuthorization.churchId, churchId),
          inArray(pixAutomaticAuthorization.state, ['pending', 'active']),
        ),
      )
      .returning({
        provider: pixAutomaticAuthorization.provider,
        reference: pixAutomaticAuthorization.reference,
      });
    const customers = await client
      .delete(providerCustomer)
      .where(eq(providerCustomer.churchId, churchId))
      .returning({ provider: providerCustomer.provider });
    // The configured provider may have created a customer we never stored:
    // it is found there by the Church's id.
    const customerProviders = new Set(
      customers.map(({ provider: owner }) => owner),
    );
    if (provider) customerProviders.add(provider);
    const requestedAt = toDate({ instant: at });
    const rows = [
      ...authorizations.map(({ provider: owner, reference }) => ({
        provider: owner,
        kind: 'cancel-authorization' as const,
        reference,
        requestedAt,
      })),
      ...[...customerProviders].map((owner) => ({
        provider: owner,
        kind: 'delete-church-customers' as const,
        reference: churchId,
        requestedAt,
      })),
    ];
    if (rows.length === 0) return;
    await client.insert(providerCleanUp).values(rows).onConflictDoNothing();
  }

  async queueCleanUp({
    provider,
    kind,
    reference,
    at,
    tx,
  }: QueueCleanUpInput): Promise<string | null> {
    const [row] = await getClient({ db: this.db, tx })
      .insert(providerCleanUp)
      .values({
        provider,
        kind,
        reference,
        requestedAt: toDate({ instant: at }),
      })
      .onConflictDoNothing()
      .returning({ id: providerCleanUp.id });
    return row?.id ?? null;
  }

  async listCleanUps({
    kind,
    limit,
    after,
  }: ListCleanUpsInput): Promise<ProviderCleanUp[]> {
    const rows = await this.db
      .select({
        id: providerCleanUp.id,
        provider: providerCleanUp.provider,
        reference: providerCleanUp.reference,
      })
      .from(providerCleanUp)
      .where(
        and(
          eq(providerCleanUp.kind, kind),
          after ? gt(providerCleanUp.id, after) : undefined,
        ),
      )
      .orderBy(asc(providerCleanUp.id))
      .limit(limit);
    return rows;
  }

  async removeCleanUp({ id }: RemoveCleanUpInput): Promise<void> {
    await this.db.delete(providerCleanUp).where(eq(providerCleanUp.id, id));
  }
}
