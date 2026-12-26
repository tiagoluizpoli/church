import { runtimeConfiguration } from '@church/db';
import type { RuntimeConfigurationRepository } from '@lunalabs/email';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type {
  FindPlatformSettingInput,
  PlatformSettingsRepository,
  SaveBillingBackOnInput,
  StoredInvoiceSettings,
  StoredRetentionSettings,
} from '../../domain/contracts/infrastructure/platform-settings.repository';
import type {
  DrizzleRuntimeConfigurationRepositoryInput,
  FindRawPairInput,
  FindRawSettingInput,
  RawSettingPair,
} from './drizzle-runtime-configuration.repository.types';
import { getClient } from './helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const EMAIL_DELIVERY_MODE_CODE = 'email_delivery_mode';
const OWNERSHIP_TRANSFER_WAIT_CODE = 'ownership_transfer_wait';
const MODULE_TURN_OFF_MAX_WAIT_CODE = 'module_turn_off_max_wait';
const BILLING_GRACE_PERIOD_DAYS_CODE = 'billing_grace_period_days';
const BILLING_SWITCH_CODE = 'billing_switch';
const BILLING_OFF = 'off';
const BILLING_INVOICES_FROM_CODE = 'billing_invoices_from';
const BILLING_INVOICE_TAX_VALUES_CODE = 'billing_invoice_tax_values';
const MODULE_RETENTION_MONTHS_CODE = 'module_retention_months';
const MODULE_RETENTION_PAUSED_CODE = 'module_retention_paused';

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

  findOwnershipTransferWait(input: FindPlatformSettingInput): Promise<unknown> {
    return this.findRaw({ ...input, code: OWNERSHIP_TRANSFER_WAIT_CODE });
  }

  findModuleTurnOffMaxWait(input: FindPlatformSettingInput): Promise<unknown> {
    return this.findRaw({ ...input, code: MODULE_TURN_OFF_MAX_WAIT_CODE });
  }

  findBillingGracePeriodDays(
    input: FindPlatformSettingInput,
  ): Promise<unknown> {
    return this.findRaw({ ...input, code: BILLING_GRACE_PERIOD_DAYS_CODE });
  }

  findBillingSwitch(input: FindPlatformSettingInput): Promise<unknown> {
    return this.findRaw({ ...input, code: BILLING_SWITCH_CODE });
  }

  async saveBillingOff(): Promise<void> {
    await this.db
      .insert(runtimeConfiguration)
      .values({ code: BILLING_SWITCH_CODE, value: BILLING_OFF })
      .onConflictDoUpdate({
        target: runtimeConfiguration.code,
        set: { value: BILLING_OFF },
      });
  }

  async saveBillingBackOn({ at }: SaveBillingBackOnInput): Promise<void> {
    // One statement: of two servers starting at once, one moment is kept.
    await this.db
      .update(runtimeConfiguration)
      .set({ value: { onSince: at } })
      .where(
        and(
          eq(runtimeConfiguration.code, BILLING_SWITCH_CODE),
          sql`${runtimeConfiguration.value} = ${JSON.stringify(BILLING_OFF)}::jsonb`,
        ),
      );
  }

  findModuleRetentionMonths(input: FindPlatformSettingInput): Promise<unknown> {
    return this.findRaw({ ...input, code: MODULE_RETENTION_MONTHS_CODE });
  }

  async findModuleRetentionSettings({
    tx,
  }: FindPlatformSettingInput): Promise<StoredRetentionSettings> {
    const [months, paused] = await this.findRawPair({
      tx,
      codes: [MODULE_RETENTION_MONTHS_CODE, MODULE_RETENTION_PAUSED_CODE],
    });
    return { months, paused };
  }

  async findInvoiceSettings({
    tx,
  }: FindPlatformSettingInput): Promise<StoredInvoiceSettings> {
    const [opensOn, taxValues] = await this.findRawPair({
      tx,
      codes: [BILLING_INVOICES_FROM_CODE, BILLING_INVOICE_TAX_VALUES_CODE],
    });
    return { opensOn, taxValues };
  }

  /** Two values in one statement, in the order asked. */
  private async findRawPair({
    codes,
    tx,
  }: FindRawPairInput): Promise<RawSettingPair> {
    // Raw, as in findRaw.
    // list-order: at most two rows, each found by its code
    const rows = await getClient({ db: this.db, tx })
      .select({
        code: runtimeConfiguration.code,
        value: sql<unknown>`${runtimeConfiguration.value}`,
      })
      .from(runtimeConfiguration)
      .where(inArray(runtimeConfiguration.code, codes));
    const storedValue = (code: string) =>
      rows.find((row) => row.code === code)?.value;
    const [first, second] = codes;
    return [storedValue(first), storedValue(second)];
  }

  private async findRaw({ code, tx }: FindRawSettingInput): Promise<unknown> {
    // Raw: drizzle parses a JSON text once more, so `"48"` would read as 48.
    // list-order: one value per configuration code (primary key)
    const [row] = await getClient({ db: this.db, tx })
      .select({ value: sql<unknown>`${runtimeConfiguration.value}` })
      .from(runtimeConfiguration)
      .where(eq(runtimeConfiguration.code, code));
    return row?.value;
  }
}
