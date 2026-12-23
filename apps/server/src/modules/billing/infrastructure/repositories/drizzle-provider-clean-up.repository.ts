import {
  bill,
  billedMonth,
  paymentHint,
  providerCleanUp,
  providerCustomer,
} from '@church/db';
import { toDate } from '@lunalabs/time';
import { and, asc, eq, gt } from 'drizzle-orm';
import type {
  CustomerCleanUp,
  DeleteChurchBillingInput,
  ListCleanUpsInput,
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
    const customers = await client
      .delete(providerCustomer)
      .where(eq(providerCustomer.churchId, churchId))
      .returning({
        provider: providerCustomer.provider,
        reference: providerCustomer.reference,
      });
    if (customers.length === 0) return;
    const requestedAt = toDate({ instant: at });
    await client
      .insert(providerCleanUp)
      .values(
        customers.map(({ provider, reference }) => ({
          provider,
          kind: 'delete-customer' as const,
          reference,
          requestedAt,
        })),
      )
      .onConflictDoNothing();
  }

  async listCleanUps({
    limit,
    after,
  }: ListCleanUpsInput): Promise<CustomerCleanUp[]> {
    const rows = await this.db
      .select({
        id: providerCleanUp.id,
        provider: providerCleanUp.provider,
        customer: providerCleanUp.reference,
      })
      .from(providerCleanUp)
      .where(
        and(
          eq(providerCleanUp.kind, 'delete-customer'),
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
