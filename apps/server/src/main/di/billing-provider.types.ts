import type { ChurchEnvironment } from './email-senders.types';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export type BillingProviderSetting = 'off' | 'fake' | 'asaas';

export interface BillingProviderSelectionInput {
  /** `BILLING_PROVIDER`; undefined when unset. */
  setting: BillingProviderSetting | undefined;
  /** `CHURCH_ENVIRONMENT`. */
  environment: ChurchEnvironment;
  asaas: AsaasCredentials;
}

/** `ASAAS_API_KEY` and `ASAAS_WEBHOOK_TOKEN`; undefined when unset. */
export interface AsaasCredentials {
  apiKey: string | undefined;
  webhookToken: string | undefined;
}

/** The provider this process runs with, chosen once at startup. */
export type BillingProviderChoice =
  | OffBillingProvider
  | FakeBillingProvider
  | AsaasBillingProvider;

export interface OffBillingProvider {
  provider: 'off';
}

export interface FakeBillingProvider {
  provider: 'fake';
}

export interface AsaasBillingProvider {
  provider: 'asaas';
  apiKey: string;
  webhookToken: string;
}

export interface BuildFakePaymentProviderInput {
  database: AnyDrizzleDb;
}

export interface BuildPaymentProviderInput
  extends BuildFakePaymentProviderInput {
  choice: BillingProviderChoice;
}
