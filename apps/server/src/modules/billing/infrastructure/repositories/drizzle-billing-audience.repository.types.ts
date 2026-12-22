import type { ListBillingContactsInput } from '../../domain/contracts/infrastructure/billing-audience.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleBillingAudienceRepositoryInput {
  db: AnyDrizzleDb;
}

export interface ListHoldersInput extends ListBillingContactsInput {
  /** The Church roles whose holders are listed. */
  roles: string[];
}
