import { type AppConfig, appConfig } from '@church/app-config';
import { bill, charge, paymentHint, paymentHistory } from '@church/db';
import { asc, eq } from 'drizzle-orm';
import { buildFakePaymentProvider } from '@/main/di/billing-provider';
import { buildBillingPayments } from '@/main/di/build-billing-payments';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { BillSettler } from '@/modules/billing/application/bill-settler';
import { InvoiceSettingsReader } from '@/modules/billing/application/invoice-settings-reader';
import { billingNotificationRequestDataSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { InvoiceProvider } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import { DrizzleBillNoticeRepository } from '@/modules/billing/infrastructure/repositories/drizzle-bill-notice.repository';
import { DrizzleBillingAudienceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-audience.repository';
import { DrizzleChargeRepository } from '@/modules/billing/infrastructure/repositories/drizzle-charge.repository';
import { DrizzleGraceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-grace.repository';
import { DrizzlePaymentHintRepository } from '@/modules/billing/infrastructure/repositories/drizzle-payment-hint.repository';
import { DrizzlePixAutomaticRepository } from '@/modules/billing/infrastructure/repositories/drizzle-pix-automatic.repository';
import { DrizzleProviderCleanUpRepository } from '@/modules/billing/infrastructure/repositories/drizzle-provider-clean-up.repository';
import type { DbFakePaymentProvider } from '@/modules/billing/infrastructure/services/fake-payment-provider';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import type { ModuleLockCommands } from '@/modules/core/domain/contracts/application/church-module-manager';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { buildBillingStanding } from '@/tests/test-support/billing-standing';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';
import type { UserHeaderApp } from '@/tests/test-support/user-header-app';

/** The fake on the test database, as the composition root builds it. */
export const buildTestFake = (): DbFakePaymentProvider =>
  buildFakePaymentProvider({ database: db });

/**
 * The provider with some calls answered by the test instead: a provider that
 * is down, or a charge paid in the instant before its cancel. Every other
 * call reaches the provider itself.
 */
export class SteerableProvider {
  readonly provider: PaymentProvider;
  private readonly steered = new Map<string, (...args: never[]) => unknown>();

  constructor(target: PaymentProvider) {
    const { steered } = this;
    this.provider = new Proxy(target, {
      get(object, key, receiver) {
        const steer = typeof key === 'string' ? steered.get(key) : undefined;
        if (steer) return steer;
        const value = Reflect.get(object, key, receiver);
        return typeof value === 'function' ? value.bind(object) : value;
      },
    });
  }

  /** From now on `method` answers through `answer`. */
  steer<K extends keyof PaymentProvider>(
    method: K,
    answer: PaymentProvider[K],
  ): void {
    this.steered.set(method, answer as (...args: never[]) => unknown);
  }

  /** `method` reaches the provider again. */
  release(method: keyof PaymentProvider): void {
    this.steered.delete(method);
  }
}

/** A payer as Billing Profile saves it: Igreja Semente's CNPJ, made up. */
export const PAYER_PROFILE = {
  legalName: 'Igreja Semente',
  documentType: 'cnpj',
  document: '11.222.333/0001-81',
  email: 'tesouraria@semente.test',
  address: {
    street: 'Rua das Flores',
    number: '120',
    complement: null,
    bairro: 'Centro',
    city: 'Campinas',
    uf: 'SP',
    cep: '13010001',
  },
} as const;

/** The CNPJ as the payer snapshot keeps it, digits only: no log may hold it. */
export const PAYER_DOCUMENT_DIGITS = '11222333000181';

export interface SaveBillingProfileInput {
  server: UserHeaderApp;
  as: string;
  church: string;
}

/** The Owner attaches a payer through the API, as Configurações does. */
export async function saveBillingProfile({
  server,
  as,
  church,
}: SaveBillingProfileInput): Promise<void> {
  const response = await server.call({
    as,
    church,
    method: 'PUT',
    path: '/billing/profile',
    payload: PAYER_PROFILE,
  });
  if (response.statusCode !== 200) {
    throw new Error(`Billing Profile not saved: ${response.body}`);
  }
}

const dayOf = (date: Date | null) =>
  date === null ? null : date.toISOString().slice(0, 10);

/** The Bill's status and its paid and reopened facts. */
export async function billStateOf(billId: string) {
  // list-order: a lookup by primary key
  const [row] = await db
    .select({
      churchId: bill.churchId,
      status: bill.status,
      paidOn: bill.paidOn,
      paidWith: bill.paidWith,
      paidLearntAt: bill.paidLearntAt,
      backToUnpaidAt: bill.backToUnpaidAt,
    })
    .from(bill)
    .where(eq(bill.id, billId));
  if (!row) return undefined;
  return {
    status: row.status,
    paidOn: dayOf(row.paidOn),
    paidWith: row.paidWith,
    paidLearntAt: row.paidLearntAt?.toISOString() ?? null,
    backToUnpaid: row.backToUnpaidAt !== null,
  };
}

/** The Bill's charges as we keep them, oldest first. */
export async function chargesOf(billId: string) {
  return await db
    .select({ reference: charge.reference, state: charge.state })
    .from(charge)
    .where(eq(charge.billId, billId))
    .orderBy(asc(charge.createdAt), asc(charge.id));
}

/** The Bill's payment history, as it was learnt. */
export async function historyOf(billId: string) {
  const rows = await db
    .select({
      reference: charge.reference,
      kind: paymentHistory.kind,
      amountCentavos: paymentHistory.amountCentavos,
      happenedOn: paymentHistory.happenedOn,
    })
    .from(paymentHistory)
    .innerJoin(charge, eq(charge.id, paymentHistory.chargeId))
    .where(eq(paymentHistory.billId, billId))
    .orderBy(
      // One apply can learn a payment and its refund at once: the day
      // each happened keeps them in order.
      asc(paymentHistory.learntAt),
      asc(paymentHistory.happenedOn),
      asc(paymentHistory.id),
    );
  return rows.map(({ happenedOn, ...row }) => ({
    ...row,
    happenedOn: dayOf(happenedOn),
  }));
}

/** Every stored webhook hint, oldest first. */
export async function hintsStored() {
  return await db
    .select({
      eventId: paymentHint.eventId,
      type: paymentHint.type,
      chargeReference: paymentHint.chargeReference,
      churchId: paymentHint.churchId,
      processed: paymentHint.processedAt,
    })
    .from(paymentHint)
    .orderBy(asc(paymentHint.receivedAt), asc(paymentHint.id));
}

export interface BuildPaymentsInput {
  provider: PaymentProvider;
  /** Asked for an invoice's PDF link; none by default, so invoices are off. */
  invoiceProvider?: InvoiceProvider;
  errorReporter: ErrorReporter;
  /** Where the charging jobs' lines go; the composition root's stderr by default. */
  logError?: (message: string) => void;
  /** Billing's settings over the app's: Pix Automático on, for one. */
  billing?: Partial<AppConfig['billing']>;
  /**
   * Core's Lock commands. By default none locks: these suites lock no Church,
   * and a Lock case runs through the server's own jobs instead.
   */
  moduleLockCommands?: Pick<ModuleLockCommands, 'requestLock' | 'unlock'>;
}

/** Core's Lock commands for a suite that locks nothing: no Lock asked, none to clear. */
const NOTHING_LOCKS: Pick<ModuleLockCommands, 'requestLock' | 'unlock'> = {
  requestLock: async () => {},
  unlock: async () => ({ hadLock: false }),
};

/** Billing's payment side alone, on the test database, as the composition root builds it. */
export function buildPayments({
  provider,
  invoiceProvider,
  errorReporter,
  logError = (message) => console.error(message),
  billing = {},
  moduleLockCommands = NOTHING_LOCKS,
}: BuildPaymentsInput) {
  const notifications = new ChurchNotifications({
    outboxRepository: new DrizzleOutboxRepository({ db }),
    churchIdentity: nullChurchIdentity,
    schemas: billingNotificationRequestDataSchemas,
    namedFields: notificationNamedFields,
  });
  return buildBillingPayments({
    config: { billing: { ...appConfig.billing, ...billing } },
    paymentProvider: provider,
    invoiceProvider: invoiceProvider ?? null,
    invoiceSettings: new InvoiceSettingsReader({
      provider: invoiceProvider?.provider ?? null,
      platformSettingsRepository: new DrizzleRuntimeConfigurationRepository({
        db,
      }),
    }),
    repositories: {
      chargeRepository: new DrizzleChargeRepository({ db }),
      paymentHintRepository: new DrizzlePaymentHintRepository({ db }),
      pixAutomaticRepository: new DrizzlePixAutomaticRepository({ db }),
      providerCleanUpRepository: new DrizzleProviderCleanUpRepository({ db }),
      billNoticeRepository: new DrizzleBillNoticeRepository({ db }),
      billingAudienceRepository: new DrizzleBillingAudienceRepository({ db }),
      churchRepository: new DrizzleChurchRepository({ db }),
      graceRepository: new DrizzleGraceRepository({ db }),
      platformSettingsRepository: new DrizzleRuntimeConfigurationRepository({
        db,
      }),
      churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
      unitOfWork: new DrizzleUnitOfWork({ db }),
    },
    services: { errorReporter, objectStorage: new InMemoryObjectStorage() },
    notifications,
    billSettler: new BillSettler({
      churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
      billingStanding: buildBillingStanding(),
      moduleLockCommands,
      billingAudienceRepository: new DrizzleBillingAudienceRepository({ db }),
      notifications,
    }),
    moduleLockCommands,
    logError,
  });
}
