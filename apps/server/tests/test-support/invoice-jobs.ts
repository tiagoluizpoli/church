import { appConfig } from '@church/app-config';
import {
  bill,
  billingProfile,
  billLine,
  fakeProviderInvoice,
  serviceInvoice,
} from '@church/db';
import { type CalendarDay, setTestClock, toDateColumn } from '@lunalabs/time';
import { asc, eq } from 'drizzle-orm';
import { afterEach, beforeEach } from 'vitest';
import { buildFakeInvoiceProvider } from '@/main/di/billing-provider';
import { buildBillingInvoices } from '@/main/di/build-billing-invoices';
import { InvoiceSettingsReader } from '@/modules/billing/application/invoice-settings-reader';
import type { InvoiceProvider } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import { InvoiceReportError } from '@/modules/billing/domain/errors/invoice-report-error';
import { DrizzleBillingProfileRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-profile.repository';
import { DrizzleServiceInvoiceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-service-invoice.repository';
import type { DbFakeInvoiceProvider } from '@/modules/billing/infrastructure/services/fake-invoice-provider';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import { buildChurch } from '@/seeds/builders/church';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { RecordingErrorReporter } from '@/tests/test-support/bill-issuer';
import { saoPaulo } from '@/tests/test-support/bills';
import { insertBill } from '@/tests/test-support/invoice-bills';
import { storeInvoiceSettings } from '@/tests/test-support/invoice-settings';
import { MADE_UP_TAX_VALUES } from '@/tests/test-support/invoice-tax-values';

export const INVOICE_CHURCH = 'c1955000-0000-4000-8000-000000000001';

/** Ana, made up: her CPF and address must never reach a log or a report. */
export const ANA = {
  payerLegalName: 'Ana Souza Inventada',
  payerDocumentType: 'cpf',
  payerDocument: '12345678909',
  payerEmail: 'ana@inventada.test',
  payerStreet: 'Rua Inventada',
  payerNumber: '10',
  payerComplement: 'Casa 2',
  payerBairro: 'Centro',
  payerCity: 'Campinas',
  payerUf: 'SP',
  payerCep: '13010001',
} as const;

/** The Church's made-up CNPJ. */
export const CNPJ = {
  ...ANA,
  payerLegalName: 'Igreja Inventada',
  payerDocumentType: 'cnpj',
  payerDocument: '11222333000181',
  payerEmail: 'tesouraria@inventada.test',
} as const;

type InvoiceCall = 'issue' | 'read' | 'list' | 'cancel';
type InvoiceRow = typeof serviceInvoice.$inferSelect;

/** The fake with every call recorded, and some answered by the test instead. */
export class SteerableInvoiceProvider {
  readonly provider: InvoiceProvider;
  readonly calls: { call: InvoiceCall; input: unknown }[] = [];
  private readonly steered = new Map<string, unknown>();

  constructor(target: InvoiceProvider) {
    const { steered, calls } = this;
    this.provider = new Proxy(target, {
      get(object, key, receiver) {
        const value = Reflect.get(object, key, receiver);
        if (typeof value !== 'function') return value;
        return (input: never) => {
          calls.push({ call: key as InvoiceCall, input });
          const steer = steered.get(String(key)) as typeof value | undefined;
          return steer ? steer(input) : value.call(object, input);
        };
      },
    });
  }

  steer<K extends InvoiceCall>(call: K, answer: InvoiceProvider[K]): void {
    this.steered.set(call, answer);
  }

  release(call: InvoiceCall): void {
    this.steered.delete(call);
  }

  inputsOf<K extends InvoiceCall>(call: K) {
    return this.calls
      .filter((made) => made.call === call)
      .map(({ input }) => input as Parameters<InvoiceProvider[K]>[0]);
  }

  reset(): void {
    this.steered.clear();
    this.calls.length = 0;
  }
}

export interface PaidBillInput {
  month?: string;
  paidOn?: string;
  /** Wall clock in São Paulo; noon of `paidOn` by default. */
  learntAt?: string;
  totalCentavos?: number;
  churchId?: string;
  payer?: typeof ANA | typeof CNPJ;
  /** One line per kind, each for Scheduling. */
  lines?: { kind: 'full' | 'pro-rated'; amountCentavos: number }[];
}

export interface InvoiceRowInput {
  billId: string;
  state?: InvoiceRow['state'];
  origin?: InvoiceRow['origin'];
  createdAt: string;
  over?: Partial<typeof serviceInvoice.$inferInsert>;
}

const calendarDay = (value: string) => value as CalendarDay;

/**
 * Billing's invoice jobs on real Postgres with the fake provider. Call it at a
 * test file's top level: it registers the hooks. March 2027's Bill is R$ 99,00
 * and invoices are open from 01/03, unless a test says otherwise.
 */
export function invoicesHarness() {
  const fake: DbFakeInvoiceProvider = buildFakeInvoiceProvider({
    database: db,
  });
  const steerable = new SteerableInvoiceProvider(fake);
  const reporter = new RecordingErrorReporter();
  const logged: string[] = [];

  /** One server's jobs: two of these are two servers. */
  const buildServer = () => {
    const platformSettingsRepository =
      new DrizzleRuntimeConfigurationRepository({ db });
    const { jobs } = buildBillingInvoices({
      config: { billing: appConfig.billing },
      invoiceProvider: steerable.provider,
      invoiceSettings: new InvoiceSettingsReader({
        provider: 'fake',
        platformSettingsRepository,
      }),
      repositories: {
        serviceInvoiceRepository: new DrizzleServiceInvoiceRepository({ db }),
        billingProfileRepository: new DrizzleBillingProfileRepository({ db }),
        unitOfWork: new DrizzleUnitOfWork({ db }),
      },
      services: { errorReporter: reporter },
      logError: (line) => logged.push(line),
    });
    const jobNamed = (name: string) => {
      const job = jobs.find((candidate) => candidate.name === name);
      if (!job) throw new Error(`No job ${name}`);
      return job;
    };
    return {
      issue: () => jobNamed('billing.issue-invoices').run(),
      check: () => jobNamed('billing.check-invoices').run(),
    };
  };
  const server = buildServer();

  const at = (wallClock: string) =>
    setTestClock({ instant: saoPaulo(wallClock) });
  const issueAt = (wallClock: string) => {
    at(wallClock);
    return server.issue();
  };
  const checkAt = (wallClock: string) => {
    at(wallClock);
    return server.check();
  };

  async function paidBill({
    month = '2027-03-01',
    paidOn = '2027-03-05',
    learntAt = `${paidOn} 12:00`,
    totalCentavos = 9900,
    churchId = INVOICE_CHURCH,
    payer = CNPJ,
    lines = [{ kind: 'full', amountCentavos: totalCentavos }],
  }: PaidBillInput = {}): Promise<string> {
    const billId = await insertBill({
      churchId,
      month: calendarDay(month),
      status: 'paid',
      totalCentavos,
      paidOn: calendarDay(paidOn),
    });
    await db
      .update(bill)
      .set({ ...payer, paidLearntAt: new Date(saoPaulo(learntAt)) })
      .where(eq(bill.id, billId));
    const day = toDateColumn({ day: calendarDay(month) });
    await db.insert(billLine).values(
      lines.map(({ kind, amountCentavos }) => ({
        billId,
        module: 'scheduling',
        kind,
        firstDay: day,
        lastDay: day,
        days: 1,
        unitPriceReais: 99,
        amountCentavos,
      })),
    );
    return billId;
  }

  /** The refund, as `reopenBill` writes it. */
  const refund = (billId: string, wallClock: string) =>
    db
      .update(bill)
      .set({
        status: 'unpaid',
        backToUnpaidAt: new Date(saoPaulo(wallClock)),
        paymentConfirmedWaitsSince: null,
      })
      .where(eq(bill.id, billId));

  /** The new payment, as `markBillPaid` writes it. */
  const payAgain = (billId: string, wallClock: string) =>
    db
      .update(bill)
      .set({
        status: 'paid',
        paidOn: toDateColumn({ day: calendarDay(wallClock.slice(0, 10)) }),
        paidLearntAt: new Date(saoPaulo(wallClock)),
      })
      .where(eq(bill.id, billId));

  const waive = (billId: string) =>
    db
      .update(bill)
      .set({ status: 'forgiven', forgivenReason: 'waived' })
      .where(eq(bill.id, billId));

  /** A row written straight to the table, such as the operator's (#1958). */
  async function insertRow({
    billId,
    state = 'waiting',
    origin = 'operator',
    createdAt,
    over = {},
  }: InvoiceRowInput): Promise<string> {
    const [row] = await db
      .insert(serviceInvoice)
      .values({
        billId,
        provider: 'fake',
        state,
        origin,
        createdAt: new Date(saoPaulo(createdAt)),
        ...over,
      })
      .returning({ id: serviceInvoice.id });
    if (!row) throw new Error('The row was not written.');
    return row.id;
  }

  const requestCancel = (id: string, wallClock: string) =>
    db
      .update(serviceInvoice)
      .set({ cancelRequestedAt: new Date(saoPaulo(wallClock)) })
      .where(eq(serviceInvoice.id, id));

  const saveProfile = (payer: typeof ANA | typeof CNPJ, cep: string) => {
    const values = {
      churchId: INVOICE_CHURCH,
      legalName: payer.payerLegalName,
      documentType: payer.payerDocumentType,
      document: payer.payerDocument,
      email: payer.payerEmail,
      street: payer.payerStreet,
      number: payer.payerNumber,
      complement: payer.payerComplement,
      bairro: payer.payerBairro,
      city: payer.payerCity,
      uf: payer.payerUf,
      cep,
      savedAt: new Date(saoPaulo('2027-03-01 09:00')),
    };
    return db.insert(billingProfile).values(values);
  };

  /** Our rows, oldest first. */
  const rows = () =>
    db
      .select()
      .from(serviceInvoice)
      .orderBy(asc(serviceInvoice.createdAt), asc(serviceInvoice.id));
  const states = async () => (await rows()).map(({ state }) => state);
  /** The invoices the provider holds, oldest first: what a duplicate shows in. */
  const atProvider = () =>
    db
      .select()
      .from(fakeProviderInvoice)
      .orderBy(asc(fakeProviderInvoice.createdAt), asc(fakeProviderInvoice.id));
  async function onlyAtProvider() {
    const [invoice, ...others] = await atProvider();
    if (!invoice || others.length > 0) {
      throw new Error(`The provider holds ${others.length + 1} or no invoices`);
    }
    return invoice;
  }

  /** Each invoice report's kind and the ids it names. */
  const reports = () =>
    reporter.reports.flatMap(({ error, contexts }) => {
      if (!(error instanceof InvoiceReportError)) return [];
      const { kind, bills, references } = contexts?.billing_invoices as {
        kind: string;
        bills?: string[];
        references?: string[];
      };
      return [{ kind, named: bills ?? references }];
    });

  beforeEach(async () => {
    await truncateAll();
    steerable.reset();
    reporter.reports.length = 0;
    logged.length = 0;
    await buildChurch({
      db,
      id: INVOICE_CHURCH,
      name: 'Igreja Inventada',
      slug: 'igreja-inventada',
      timezone: 'America/Sao_Paulo',
    });
    await storeInvoiceSettings({
      opensOn: '2027-03-01',
      taxValues: MADE_UP_TAX_VALUES,
    });
  });

  afterEach(() => {
    steerable.reset();
  });

  return {
    fake,
    steerable,
    reporter,
    logged,
    buildServer,
    at,
    issueAt,
    checkAt,
    paidBill,
    refund,
    payAgain,
    waive,
    insertRow,
    requestCancel,
    saveProfile,
    rows,
    states,
    atProvider,
    onlyAtProvider,
    reports,
  };
}
