import type {
  BillingProviderChoice,
  BillingProviderSelectionInput,
  BuildFakePaymentProviderInput,
  BuildPaymentProviderInput,
} from './billing-provider.types';
import type { FakePaymentPolicy } from '@/modules/billing/domain/contracts/infrastructure/fake-payment-provider';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import { DbFakePaymentProvider } from '@/modules/billing/infrastructure/services/fake-payment-provider';

/** Asaas's minimum charge, R$ 5,00, so the fake answers as Asaas will (ticket 11 confirms it). */
const FAKE_MINIMUM_CHARGE_CENTS = 500;

/** Up to the Pix QR's 12 months after the due day (Q10); ticket 11 finds Asaas's longest. */
const FAKE_BOLETO_VALIDITY_DAYS = 365;

const FAKE_PAYMENT_POLICY: FakePaymentPolicy = {
  minimumChargeCents: FAKE_MINIMUM_CHARGE_CENTS,
  boletoValidityDays: FAKE_BOLETO_VALIDITY_DAYS,
};

/**
 * `BILLING_PROVIDER`, checked once at startup (spec #1551 section 5). It is
 * never inferred from a key. A deployed environment must name it, production
 * never runs the fake, and `asaas` needs both of its secrets. Unset locally
 * (and so in tests) is the fake. Every refusal stops the server.
 */
export function selectBillingProvider({
  setting,
  environment,
  asaas,
}: BillingProviderSelectionInput): BillingProviderChoice {
  if (setting === undefined) {
    if (environment !== 'local') {
      throw new Error(
        `BILLING_PROVIDER must be set (off, fake or asaas) in the ${environment} environment.`,
      );
    }
    return { provider: 'fake' };
  }
  if (setting === 'off') return { provider: 'off' };
  if (setting === 'fake') {
    if (environment === 'production') {
      throw new Error('BILLING_PROVIDER=fake is refused in production.');
    }
    return { provider: 'fake' };
  }
  const { apiKey, webhookToken } = asaas;
  const missing = [
    apiKey ? undefined : 'ASAAS_API_KEY',
    webhookToken ? undefined : 'ASAAS_WEBHOOK_TOKEN',
  ].filter((name) => name !== undefined);
  if (!apiKey || !webhookToken) {
    throw new Error(`BILLING_PROVIDER=asaas needs ${missing.join(' and ')}.`);
  }
  return { provider: 'asaas', apiKey, webhookToken };
}

/** The fake, as the server and the operator commands run it. */
export function buildFakePaymentProvider({
  database,
}: BuildFakePaymentProviderInput): DbFakePaymentProvider {
  return new DbFakePaymentProvider({
    db: database,
    policy: FAKE_PAYMENT_POLICY,
  });
}

/** The payment seam for the choice; null when billing is off. */
export function buildPaymentProvider({
  choice,
  database,
}: BuildPaymentProviderInput): PaymentProvider | null {
  if (choice.provider === 'off') return null;
  if (choice.provider === 'fake') return buildFakePaymentProvider({ database });
  // The Asaas client and adapter are ticket 5 (#1788); until then nothing can run it.
  throw new Error('BILLING_PROVIDER=asaas has no adapter yet (#1788).');
}
