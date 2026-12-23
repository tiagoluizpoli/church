import {
  bill,
  billedMonth,
  paymentHint,
  pixAutomaticAuthorization,
  providerCleanUp,
  providerCustomer,
} from '@church/db';
import { toDate } from '@lunalabs/time';
import { and, asc, eq, gt, inArray } from 'drizzle-orm';
import type {
  DeleteChurchBillingInput,
  ListCleanUpsInput,
  ProviderCleanUp,
  ProviderCleanUpRepository,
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
    at,
    tx,
  }: DeleteChurchBillingInput): Promise<void> {
    const client = getClient({ db: this.db, tx });
    await client.delete(paymentHint).where(eq(paymentHint.churchId, churchId));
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
      .returning({
        provider: providerCustomer.provider,
        reference: providerCustomer.reference,
      });
    const requestedAt = toDate({ instant: at });
    const rows = [
      ...authorizations.map(({ provider, reference }) => ({
        provider,
        kind: 'cancel-authorization' as const,
        reference,
        requestedAt,
      })),
      ...customers.map(({ provider, reference }) => ({
        provider,
        kind: 'delete-customer' as const,
        reference,
        requestedAt,
      })),
    ];
    if (rows.length === 0) return;
    await client.insert(providerCleanUp).values(rows).onConflictDoNothing();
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
