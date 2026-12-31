import { db } from '@church/db';
import { describe, expect, it, vi } from 'vitest';
import {
  buildInvoiceProvider,
  buildPaymentProvider,
  selectBillingProvider,
} from '@/main/di/billing-provider';
import { AsaasInvoiceProvider } from '@/modules/billing/infrastructure/services/asaas-invoice-provider';
import {
  ASAAS_MINIMUM_CHARGE_CENTS,
  AsaasPaymentProvider,
} from '@/modules/billing/infrastructure/services/asaas-payment-provider';
import { DbFakeInvoiceProvider } from '@/modules/billing/infrastructure/services/fake-invoice-provider';
import { DbFakePaymentProvider } from '@/modules/billing/infrastructure/services/fake-payment-provider';

// Not real secrets: the selection only checks that they are present.
const KEYS = { apiKey: 'unit-api-key', webhookToken: 'unit-webhook-token' };
const NO_KEYS = { apiKey: undefined, webhookToken: undefined };

describe('selectBillingProvider', () => {
  it.each([
    'development',
    'staging',
    'production',
  ] as const)('refuses to start the %s environment without BILLING_PROVIDER', (environment) => {
    expect(() =>
      selectBillingProvider({ setting: undefined, environment, asaas: KEYS }),
    ).toThrow(
      `BILLING_PROVIDER must be set (off, fake or asaas) in the ${environment} environment.`,
    );
  });

  it('defaults to the fake locally, which is where tests run', () => {
    expect(
      selectBillingProvider({
        setting: undefined,
        environment: 'local',
        asaas: NO_KEYS,
      }),
    ).toEqual({ provider: 'fake' });
  });

  it('refuses the fake in production', () => {
    expect(() =>
      selectBillingProvider({
        setting: 'fake',
        environment: 'production',
        asaas: KEYS,
      }),
    ).toThrow('BILLING_PROVIDER=fake is refused in production.');
  });

  it.each([
    'local',
    'development',
    'staging',
  ] as const)('runs the fake in the %s environment when named', (environment) => {
    expect(
      selectBillingProvider({ setting: 'fake', environment, asaas: NO_KEYS }),
    ).toEqual({
      provider: 'fake',
    });
  });

  it.each([
    'local',
    'development',
    'staging',
    'production',
  ] as const)('runs with billing off in the %s environment, with no keys', (environment) => {
    expect(
      selectBillingProvider({ setting: 'off', environment, asaas: NO_KEYS }),
    ).toEqual({
      provider: 'off',
    });
  });

  it.each([
    [
      NO_KEYS,
      'BILLING_PROVIDER=asaas needs ASAAS_API_KEY and ASAAS_WEBHOOK_TOKEN.',
    ],
    [
      { apiKey: 'unit-api-key', webhookToken: undefined },
      'BILLING_PROVIDER=asaas needs ASAAS_WEBHOOK_TOKEN.',
    ],
    [
      { apiKey: undefined, webhookToken: 'unit-webhook-token' },
      'BILLING_PROVIDER=asaas needs ASAAS_API_KEY.',
    ],
  ])('refuses asaas without its secrets (%o)', (asaas, message) => {
    expect(() =>
      selectBillingProvider({
        setting: 'asaas',
        environment: 'staging',
        asaas,
      }),
    ).toThrow(message);
  });

  it('runs asaas with both secrets, never guessing it from a key alone', () => {
    expect(
      selectBillingProvider({
        setting: 'asaas',
        environment: 'staging',
        asaas: KEYS,
      }),
    ).toEqual({
      provider: 'asaas',
      ...KEYS,
    });
    expect(
      selectBillingProvider({
        setting: undefined,
        environment: 'local',
        asaas: KEYS,
      }),
    ).toEqual({ provider: 'fake' });
  });
});

// The pool never connects here: building a provider makes no query.
describe('buildPaymentProvider', () => {
  it('builds nothing when billing is off', () => {
    expect(
      buildPaymentProvider({ choice: { provider: 'off' }, database: db }),
    ).toBeNull();
  });

  it("builds the fake, answering Asaas's minimum of R$ 5,00", () => {
    const provider = buildPaymentProvider({
      choice: { provider: 'fake' },
      database: db,
    });
    expect(provider).toBeInstanceOf(DbFakePaymentProvider);
    expect(provider?.minimumChargeCents()).toBe(500);
  });

  it('builds the Asaas adapter, answering its provisional minimum (N1)', () => {
    const provider = buildPaymentProvider({
      choice: { provider: 'asaas', ...KEYS },
      database: db,
    });
    expect(provider).toBeInstanceOf(AsaasPaymentProvider);
    expect(provider?.minimumChargeCents()).toBe(ASAAS_MINIMUM_CHARGE_CENTS);
  });
});

describe('buildInvoiceProvider', () => {
  it('builds nothing when billing is off', () => {
    expect(
      buildInvoiceProvider({ choice: { provider: 'off' }, database: db }),
    ).toBeNull();
  });

  it('builds the fake beside the fake payments', () => {
    expect(
      buildInvoiceProvider({ choice: { provider: 'fake' }, database: db }),
    ).toBeInstanceOf(DbFakeInvoiceProvider);
  });

  it('builds the Asaas adapter, each request limited to 10 seconds', async () => {
    const limit = vi.spyOn(AbortSignal, 'timeout');
    const sent = vi.fn(async () => Response.json({ hasMore: false, data: [] }));
    vi.stubGlobal('fetch', sent);
    const provider = buildInvoiceProvider({
      choice: { provider: 'asaas', ...KEYS },
      database: db,
    });

    expect(provider).toBeInstanceOf(AsaasInvoiceProvider);
    await provider?.list({ by: 'reference', reference: 'church-nfse-none' });

    expect(sent).toHaveBeenCalledTimes(1);
    expect(limit.mock.calls).toEqual([[10_000]]);
    vi.unstubAllGlobals();
    limit.mockRestore();
  });
});
