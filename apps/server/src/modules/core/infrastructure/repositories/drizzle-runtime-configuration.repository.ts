import { runtimeConfiguration } from '@church/db';
import type { RuntimeConfigurationRepository } from '@lunalabs/email';
import { eq, sql } from 'drizzle-orm';
import type {
  FindOwnershipTransferWaitInput,
  PlatformSettingsRepository,
} from '../../domain/contracts/infrastructure/platform-settings.repository';
import type { DrizzleRuntimeConfigurationRepositoryInput } from './drizzle-runtime-configuration.repository.types';
import { getClient } from './helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const EMAIL_DELIVERY_MODE_CODE = 'email_delivery_mode';
const OWNERSHIP_TRANSFER_WAIT_CODE = 'ownership_transfer_wait';

/** Freezes the current mode into an outbox insert, in that same statement. */
export const currentEmailDeliveryMode = sql`(SELECT ${runtimeConfiguration.value} FROM ${runtimeConfiguration} WHERE ${runtimeConfiguration.code} = ${EMAIL_DELIVERY_MODE_CODE})`;

export class DrizzleRuntimeConfigurationRepository
  implements RuntimeConfigurationRepository, PlatformSettingsRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleRuntimeConfigurationRepositoryInput) {
    this.db = db;
  }

  async findEmailDeliveryMode(): Promise<unknown> {
    // list-order: one value per configuration code (primary key)
    const [row] = await this.db
      .select({ value: runtimeConfiguration.value })
      .from(runtimeConfiguration)
      .where(eq(runtimeConfiguration.code, EMAIL_DELIVERY_MODE_CODE));
    return row?.value;
  }

  async findOwnershipTransferWait({
    tx,
  }: FindOwnershipTransferWaitInput): Promise<unknown> {
    // Raw: drizzle parses a JSON text once more, so `"48"` would read as 48.
    // list-order: one value per configuration code (primary key)
    const [row] = await getClient({ db: this.db, tx })
      .select({ value: sql<unknown>`${runtimeConfiguration.value}` })
      .from(runtimeConfiguration)
      .where(eq(runtimeConfiguration.code, OWNERSHIP_TRANSFER_WAIT_CODE));
    return row?.value;
  }
}
