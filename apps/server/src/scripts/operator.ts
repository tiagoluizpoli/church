import { appConfig } from '@church/app-config';
import { createDb, type TenancyWriter, user } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { S3ObjectStorage } from '@lunalabs/file-storage';
import { InvalidTimeValueError, now, today } from '@lunalabs/time';
import { eq, sql } from 'drizzle-orm';
import { announceTerms } from './announce-terms';
import { billingStatusCommand } from './billing-status';
import {
  assertConnectedTo,
  CONNECTED_IDENTITY_QUERY,
  type ConnectedEnvironment,
} from './connected-environment';
import { courtesyCommand } from './courtesy';
import { deleteAccountCommand } from './delete-account';
import {
  ensurePlatformOperator,
  PLATFORM_OPERATOR_EMAIL,
  type PlatformOperator,
} from './ensure-platform-operator';
import {
  buildOperatorBilling,
  buildOperatorBillingStatus,
  buildOperatorCourtesy,
  buildOperatorInvoices,
} from './operator-billing';
import { operatorInvoices } from './operator-invoices';
import { operatorWaive } from './operator-waive';
import {
  type ProvisionChurchResult,
  provisionChurch,
} from './provision-church';
import { reassignOwnerCommand } from './reassign-owner';
import { registerPaymentWebhook } from './register-payment-webhook';
import { retentionStatus } from './retention-status';
import { setPrice } from './set-price';
import { SIMULATED_INVOICE_EVENTS, simulateInvoice } from './simulate-invoice';
import { SIMULATED_PAYMENT_EVENTS, simulatePayment } from './simulate-payment';
import {
  buildAsaasClient,
  buildFakeInvoiceProvider,
  buildFakePaymentProvider,
  buildInvoiceProvider,
  selectBillingProvider,
} from '@/main/di/billing-provider';
import type { BillingProviderSetting } from '@/main/di/billing-provider.types';
import { PaymentHintRecorder } from '@/modules/billing/application/payment-hint-recorder';
import type { IBillWaiver } from '@/modules/billing/domain/contracts/application/bill-waiver';
import type { IBillingAnnouncements } from '@/modules/billing/domain/contracts/application/billing-announcements';
import type { IBillingCourtesy } from '@/modules/billing/domain/contracts/application/billing-courtesy';
import type { IBillingStatusReader } from '@/modules/billing/domain/contracts/application/billing-status-reader';
import type { IPaymentHintRecorder } from '@/modules/billing/domain/contracts/application/payment-hint-recorder';
import type { FakeInvoiceProvider } from '@/modules/billing/domain/contracts/infrastructure/fake-invoice-provider';
import type { FakePaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/fake-payment-provider';
import type { PaymentProviderName } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import { DrizzlePaymentHintRepository } from '@/modules/billing/infrastructure/repositories/drizzle-payment-hint.repository';
import type { AsaasApi } from '@/modules/billing/infrastructure/services/asaas-client.types';
import { DbChurchIdentitySnapshotter } from '@/modules/core/application/db-church-identity-snapshotter';
import type { OperatorAccountDeletion } from '@/modules/core/domain/contracts/application/account-deletion-manager';
import type { IOwnerReassigner } from '@/modules/core/domain/contracts/application/ownership-transfer-manager';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';

const OPERATOR_ENVIRONMENTS = [
  'development',
  'modules',
  'staging',
  'production',
] as const;
type OperatorEnvironment = (typeof OPERATOR_ENVIRONMENTS)[number];

const REASON_MAX_LENGTH = 500;

/** Every Church is in Brazil (#595); the database's own default stays UTC (ADR-0003). */
const DEFAULT_CHURCH_TIMEZONE = 'America/Sao_Paulo';

const USAGE = [
  'Usage:',
  '  operator setup-identity --environment <env>',
  '  operator provision-church --environment <env> --name <name> [--slug <slug>] --admin-email <email> [--base-url <url>] [--timezone <IANA name>] --reason <why>',
  '  operator set-price --environment <env> --module <module> --range <1-6> --reais <whole reais> --effective-from <UTC instant> --reason <why>',
  '  operator announce-terms --environment <env> --version <version> --effective-from <UTC instant> --reason <why>',
  `  operator simulate-payment --environment <env> --church <slug or id> --month <yyyy-MM> --event <${SIMULATED_PAYMENT_EVENTS.join('|')}> [--paid-on <yyyy-MM-dd> with confirm] [--on <yyyy-MM-dd> with refund]`,
  `  operator simulate-invoice --environment <env> --church <slug or id> --month <yyyy-MM> --event <${SIMULATED_INVOICE_EVENTS.join('|')}>`,
  '  operator register-payment-webhook --environment <env> --base-url <https server address> --alert-email <email>',
  '  operator retention-status --environment <env>',
  '  operator grant-courtesy --environment <env> --church <slug> [--until <YYYY-MM-DD>] --reason <why> [--confirm]',
  '  operator end-courtesy --environment <env> --church <slug> [--on <YYYY-MM-DD>] --reason <why> [--confirm]',
  '  operator waive --environment <env> --church <slug> --month <yyyy-MM> --reason <why> [--confirm]',
  '  operator issue-invoice --environment <env> (--church <slug> --month <yyyy-MM> | --bill <Bill ID> | --all-refused) --reason <why> [--confirm]',
  '  operator cancel-invoice --environment <env> (--church <slug> --month <yyyy-MM> | --bill <Bill ID>) --reason <why> [--confirm]',
  '  operator billing-status --environment <env>',
  '  operator reassign-owner --environment <env> --church <slug> --email <email> --reason <why> [--confirm]',
  '  operator delete-account --environment <env> (--email <email> | --user-id <id>) [--confirm <User ID>] [--delete-churches <id>[,<id>]]',
  '',
  `<env>: ${OPERATOR_ENVIRONMENTS.join(', ')}; the one this process runs as, on database and role church_<env>. modules runs as development.`,
  'Run setup-identity first: every other command but delete-account refuses until it has run.',
  `--timezone: the Church Timezone, ${DEFAULT_CHURCH_TIMEZONE} when left out.`,
  `--reason: why, up to ${REASON_MAX_LENGTH} characters, kept for good. Never a name, CPF, CNPJ or contact.`,
].join('\n');

export interface RunOperatorCommandInput {
  db: TenancyWriter;
  argv: string[];
  /** The environment label and database identity this process is actually connected to. */
  connected: ConnectedEnvironment;
  /** The price and Terms commands: they write and queue their Notifications together. */
  billing: IBillingAnnouncements;
  /** The Courtesy commands; built on `db` when left out. */
  courtesy?: IBillingCourtesy;
  /** `billing-status`'s read; built on `db` when left out. */
  billingStatus?: IBillingStatusReader;
  /** The BILLING_PROVIDER this process runs with; the simulate commands need the fake. Unset is not the fake. */
  paymentProvider?: OperatorPaymentProvider;
  /** Set only when BILLING_PROVIDER=asaas; unset refuses register-payment-webhook. */
  asaas?: OperatorAsaas;
  /** The configured invoice provider's name; null or unset: this environment has none. */
  invoiceProvider?: PaymentProviderName | null;
  /** Built only for `waive`, with the configured provider. */
  waiver?: IBillWaiver;
  /** delete-account: the server's own Account deletion. Absent, that command refuses. */
  accountDeletion?: OperatorAccountDeletion;
  /** reassign-owner: the server's own Ownership Transfer. Absent, that command refuses. */
  ownerReassigner?: IOwnerReassigner;
}

export type OperatorPaymentProvider =
  | OperatorPaymentProviderWithoutFake
  | OperatorPaymentProviderFake;

export interface OperatorPaymentProviderWithoutFake {
  provider: Exclude<BillingProviderSetting, 'fake'>;
}

export interface OperatorPaymentProviderFake {
  provider: 'fake';
  fake: FakePaymentProvider;
  fakeInvoices: FakeInvoiceProvider;
  /** Stores the fake event's hint, as the webhook route would. */
  recorder: IPaymentHintRecorder;
}

/** BILLING_PROVIDER=asaas with its secrets: register-payment-webhook needs it. */
export interface OperatorAsaas {
  client: AsaasApi;
  webhookToken: string;
}

interface ParseFlagsInput {
  argv: string[];
}

/** Every command's flags; a flag given twice is refused, so a second value never wins silently. */
function parseFlags({ argv }: ParseFlagsInput): Map<string, string> {
  const flags = new Map<string, string>();
  const seen = new Set<string>();
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const value = argv[index + 1];
    if (!arg?.startsWith('--')) continue;
    if (seen.has(arg)) {
      throw new Error(`${arg} is given twice.\n${USAGE}`);
    }
    seen.add(arg);
    if (value !== undefined) {
      flags.set(arg.slice(2), value);
    }
  }
  return flags;
}

interface RequireFlagsInput {
  flags: Map<string, string>;
  names: string[];
}

function requireFlags({ flags, names }: RequireFlagsInput): string[] {
  const missing = names.filter((name) => !flags.get(name));
  if (missing.length > 0) {
    throw new Error(
      `Missing required input: ${missing.map((name) => `--${name}`).join(', ')}\n${USAGE}`,
    );
  }
  return names.map((name) => flags.get(name) as string);
}

interface ReasonOfInput {
  flags: Map<string, string>;
}

/**
 * Every changing command's `--reason`: trimmed, not blank, at most 500
 * characters. A value that is the next flag (`--reason --environment …`)
 * counts as missing.
 */
function reasonOf({ flags }: ReasonOfInput): string {
  const reason = flags.get('reason')?.trim() ?? '';
  if (reason === '' || reason.startsWith('--')) {
    throw new Error(`Missing required input: --reason\n${USAGE}`);
  }
  // Counted as the database counts: by character, not by UTF-16 unit.
  if ([...reason].length > REASON_MAX_LENGTH) {
    throw new Error(
      `--reason must be at most ${REASON_MAX_LENGTH} characters.`,
    );
  }
  return reason;
}

interface TimezoneOfInput {
  flags: Map<string, string>;
}

/** provision-church's `--timezone`, refused as every read of a Church's day would refuse it. */
function timezoneOf({ flags }: TimezoneOfInput): string {
  const timezone = flags.get('timezone') ?? DEFAULT_CHURCH_TIMEZONE;
  try {
    today({ instant: now(), timeZone: timezone });
  } catch (error) {
    if (!(error instanceof InvalidTimeValueError)) throw error;
    throw new Error(
      `--timezone must be an IANA name, such as ${DEFAULT_CHURCH_TIMEZONE}.`,
    );
  }
  return timezone;
}

interface AssertTargetInput {
  requested: string;
  connected: ConnectedEnvironment;
}

/** Refuses before any write: the named target must be a deployable environment and be the one this process is connected to. */
function assertTarget({
  requested,
  connected,
}: AssertTargetInput): OperatorEnvironment {
  if (!OPERATOR_ENVIRONMENTS.includes(requested as OperatorEnvironment)) {
    throw new Error(
      `Refusing target "${requested}": expected one of ${OPERATOR_ENVIRONMENTS.join(', ')}.`,
    );
  }
  assertConnectedTo({ requested, connected });
  return requested as OperatorEnvironment;
}

/**
 * Explicit Platform Operator commands. Nothing runs these on deployment or
 * startup; an operator invokes them against the environment they name.
 */
export async function runOperatorCommand({
  db,
  argv,
  connected,
  billing,
  courtesy = buildOperatorCourtesy({ db }),
  paymentProvider,
  asaas,
  invoiceProvider = null,
  billingStatus = buildOperatorBillingStatus({ db, invoiceProvider }),
  waiver,
  accountDeletion,
  ownerReassigner,
}: RunOperatorCommandInput): Promise<ProvisionChurchResult | undefined> {
  const [command, ...rest] = argv;
  const flags = parseFlags({ argv: rest });

  if (command === 'setup-identity') {
    assertArguments({ rest, valueFlags: ['environment'], switches: [] });
    const [requested] = requireFlags({ flags, names: ['environment'] });
    assertTarget({ requested: requested as string, connected });
    const operator = await ensurePlatformOperator({ db });
    console.log(`Platform Operator identity ready: ${operator.id}`);
    return undefined;
  }

  if (command === 'provision-church') {
    assertArguments({
      rest,
      valueFlags: [
        'environment',
        'name',
        'slug',
        'admin-email',
        'base-url',
        'timezone',
        'reason',
      ],
      switches: [],
    });
    const [requested, churchName, adminEmail] = requireFlags({
      flags,
      names: ['environment', 'name', 'admin-email'],
    }) as [string, string, string];
    const churchSlug = flags.get('slug');
    const timezone = timezoneOf({ flags });
    const reason = reasonOf({ flags });
    assertTarget({ requested, connected });

    const operator = await ensurePlatformOperatorExisting({ db });
    return await provisionChurch({
      db,
      churchName,
      churchSlug,
      adminEmail,
      operatorUserId: operator.id,
      reason,
      baseUrl: flags.get('base-url'),
      timezone,
    });
  }

  if (command === 'set-price') {
    assertArguments({
      rest,
      valueFlags: [
        'environment',
        'module',
        'range',
        'reais',
        'effective-from',
        'reason',
      ],
      switches: [],
    });
    const [requested, module, range, reais, effectiveFrom] = requireFlags({
      flags,
      names: ['environment', 'module', 'range', 'reais', 'effective-from'],
    }) as [string, string, string, string, string];
    const reason = reasonOf({ flags });
    assertTarget({ requested, connected });
    const operator = await ensurePlatformOperatorExisting({ db });
    const told = await setPrice({
      billing,
      module,
      range,
      reais,
      effectiveFrom,
      operatorId: operator.id,
      reason,
    });
    console.log(
      `Price set: ${module}, Member Range ${range}, R$ ${reais} from ${effectiveFrom}. Churches told: ${told}.`,
    );
    return undefined;
  }

  if (command === 'announce-terms') {
    assertArguments({
      rest,
      valueFlags: ['environment', 'version', 'effective-from', 'reason'],
      switches: [],
    });
    const [requested, version, effectiveFrom] = requireFlags({
      flags,
      names: ['environment', 'version', 'effective-from'],
    }) as [string, string, string];
    const reason = reasonOf({ flags });
    assertTarget({ requested, connected });
    const operator = await ensurePlatformOperatorExisting({ db });
    const told = await announceTerms({
      billing,
      version,
      effectiveFrom,
      operatorId: operator.id,
      reason,
    });
    console.log(
      `Terms version ${version} announced, effective from ${effectiveFrom}. Churches told: ${told}.`,
    );
    return undefined;
  }

  if (command === 'simulate-payment') {
    assertArguments({
      rest,
      valueFlags: ['environment', 'church', 'month', 'event', 'paid-on', 'on'],
      switches: [],
    });
    const [requested, church, month, event] = requireFlags({
      flags,
      names: ['environment', 'church', 'month', 'event'],
    }) as [string, string, string, string];
    assertTarget({ requested, connected });
    if (paymentProvider?.provider !== 'fake') {
      throw new Error(
        `simulate-payment runs only with BILLING_PROVIDER=fake, not ${paymentProvider?.provider ?? 'unset'}.`,
      );
    }
    const { chargeId, event: emitted } = await simulatePayment({
      db,
      fake: paymentProvider.fake,
      recorder: paymentProvider.recorder,
      church,
      month,
      event,
      paidOn: flags.get('paid-on'),
      on: flags.get('on'),
    });
    console.log(
      `Simulated ${event} on charge ${chargeId}: event ${emitted.eventId} (${emitted.type}), its hint stored for billing.process-payment-events.`,
    );
    return undefined;
  }

  if (command === 'simulate-invoice') {
    assertArguments({
      rest,
      valueFlags: ['environment', 'church', 'month', 'event'],
      switches: [],
    });
    const [requested, church, month, event] = requireFlags({
      flags,
      names: ['environment', 'church', 'month', 'event'],
    }) as [string, string, string, string];
    assertTarget({ requested, connected });
    if (paymentProvider?.provider !== 'fake') {
      throw new Error(
        `simulate-invoice runs only with BILLING_PROVIDER=fake, not ${paymentProvider?.provider ?? 'unset'}.`,
      );
    }
    const { invoiceId, state } = await simulateInvoice({
      db,
      fakeInvoices: paymentProvider.fakeInvoices,
      church,
      month,
      event,
    });
    console.log(
      `Simulated ${event} on invoice ${invoiceId}: ${state} at the fake provider.`,
    );
    return undefined;
  }

  if (command === 'register-payment-webhook') {
    assertArguments({
      rest,
      valueFlags: ['environment', 'base-url', 'alert-email'],
      switches: [],
    });
    const [requested, baseUrl, alertEmail] = requireFlags({
      flags,
      names: ['environment', 'base-url', 'alert-email'],
    }) as [string, string, string];
    assertTarget({ requested, connected });
    if (!asaas) {
      throw new Error(
        'register-payment-webhook runs only with BILLING_PROVIDER=asaas and its secrets.',
      );
    }
    const webhook = await registerPaymentWebhook({
      client: asaas.client,
      webhookToken: asaas.webhookToken,
      baseUrl,
      alertEmail,
      pixAutomaticEnabled: appConfig.billing.pixAutomaticEnabled,
    });
    console.log(
      `Payment webhook ${webhook.id} registered for ${webhook.url} (${webhook.sendType}).`,
    );
    return undefined;
  }

  if (command === 'retention-status') {
    assertArguments({ rest, valueFlags: ['environment'], switches: [] });
    const [requested] = requireFlags({ flags, names: ['environment'] });
    assertTarget({ requested: requested as string, connected });
    await ensurePlatformOperatorExisting({ db });
    const lines = await retentionStatus({ db, at: now() });
    for (const line of lines) {
      console.log(line);
    }
    return undefined;
  }

  if (command === 'grant-courtesy' || command === 'end-courtesy') {
    const dayFlag = command === 'grant-courtesy' ? 'until' : 'on';
    assertArguments({
      rest,
      valueFlags: ['environment', 'church', dayFlag, 'reason'],
      switches: ['confirm'],
    });
    const [requested, church] = requireFlags({
      flags,
      names: ['environment', 'church'],
    }) as [string, string];
    const reason = reasonOf({ flags });
    assertTarget({ requested, connected });
    const operator = await ensurePlatformOperatorExisting({ db });
    const lines = await courtesyCommand({
      courtesy,
      command,
      church,
      day: flags.get(dayFlag),
      operatorId: operator.id,
      reason,
      // A bare flag: parseFlags reads only flags with a value.
      confirm: rest.includes('--confirm'),
    });
    for (const line of lines) console.log(line);
    return undefined;
  }

  if (command === 'billing-status') {
    assertArguments({ rest, valueFlags: ['environment'], switches: [] });
    const [requested] = requireFlags({ flags, names: ['environment'] });
    assertTarget({ requested: requested as string, connected });
    await ensurePlatformOperatorExisting({ db });
    const lines = await billingStatusCommand({ reader: billingStatus });
    for (const line of lines) console.log(line);
    return undefined;
  }

  if (command === 'waive') {
    assertArguments({
      rest,
      valueFlags: ['environment', 'church', 'month', 'reason'],
      switches: ['confirm'],
    });
    const [requested, churchSlug, month] = requireFlags({
      flags,
      names: ['environment', 'church', 'month'],
    }) as [string, string, string];
    const reason = reasonOf({ flags });
    assertTarget({ requested, connected });
    if (!waiver) throw new Error('waive needs the billing wiring.');
    const operator = await ensurePlatformOperatorExisting({ db });
    await operatorWaive({
      waiver,
      churchSlug,
      month,
      operatorId: operator.id,
      reason,
      confirm: rest.includes('--confirm'),
    });
    return undefined;
  }

  if (command === 'issue-invoice' || command === 'cancel-invoice') {
    const issues = command === 'issue-invoice';
    assertArguments({
      rest,
      valueFlags: ['environment', 'church', 'month', 'bill', 'reason'],
      switches: issues ? ['confirm', 'all-refused'] : ['confirm'],
    });
    const [requested] = requireFlags({ flags, names: ['environment'] }) as [
      string,
    ];
    const allRefused = rest.includes('--all-refused');
    const byChurch = flags.has('church') || flags.has('month');
    const named = [byChurch, flags.has('bill'), allRefused];
    if (named.filter(Boolean).length !== 1) {
      const ways = issues
        ? '--church with --month, --bill, or --all-refused'
        : '--church with --month, or --bill';
      throw new Error(`Name one: ${ways}.\n${USAGE}`);
    }
    if (byChurch) requireFlags({ flags, names: ['church', 'month'] });
    const reason = reasonOf({ flags });
    assertTarget({ requested, connected });
    const operator = await ensurePlatformOperatorExisting({ db });
    await operatorInvoices({
      invoices: buildOperatorInvoices({ db, invoiceProvider }),
      command,
      church: flags.get('church'),
      month: flags.get('month'),
      bill: flags.get('bill'),
      operatorId: operator.id,
      reason,
      confirm: rest.includes('--confirm'),
    });
    return undefined;
  }

  if (command === 'reassign-owner') {
    assertArguments({
      rest,
      valueFlags: ['environment', 'church', 'email', 'reason'],
      switches: ['confirm'],
    });
    const [requested, church, email] = requireFlags({
      flags,
      names: ['environment', 'church', 'email'],
    }) as [string, string, string];
    const reason = reasonOf({ flags });
    assertTarget({ requested, connected });
    if (!ownerReassigner) {
      throw new Error(
        "reassign-owner needs the server's Ownership Transfer wired in.",
      );
    }
    const operator = await ensurePlatformOperatorExisting({ db });
    const lines = await reassignOwnerCommand({
      reassigner: ownerReassigner,
      church,
      email,
      operatorId: operator.id,
      reason,
      confirm: rest.includes('--confirm'),
    });
    for (const line of lines) console.log(line);
    return undefined;
  }

  if (command === 'delete-account') {
    assertArguments({
      rest,
      valueFlags: [
        'environment',
        'email',
        'user-id',
        'confirm',
        'delete-churches',
      ],
      switches: [],
    });
    const [requested] = requireFlags({ flags, names: ['environment'] });
    assertTarget({ requested: requested as string, connected });
    if (!accountDeletion) {
      throw new Error(
        "delete-account needs the server's Account deletion wired in.",
      );
    }
    await deleteAccountCommand({
      db,
      accountDeletion,
      email: flags.get('email'),
      userId: flags.get('user-id'),
      confirm: flags.get('confirm'),
      deleteChurches: flags.get('delete-churches'),
    });
    return undefined;
  }

  throw new Error(`Unknown command "${command ?? ''}".\n${USAGE}`);
}

interface AssertArgumentsInput {
  rest: string[];
  /** The flags that take a value. */
  valueFlags: string[];
  /** The flags that take none. */
  switches: string[];
}

/** The flags whose missing value is said as a day's. */
const DAY_FLAGS = ['until', 'on'];

/**
 * Refuses an unknown flag, a flag without its value and a word without a
 * flag (parseFlags refuses a repeated one): it would drop each of them, and the
 * command would act on something nobody typed. No refusal echoes a value.
 */
function assertArguments({ rest, valueFlags, switches }: AssertArgumentsInput) {
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index] ?? '';
    if (!arg.startsWith('--')) {
      throw new Error(
        `A value without its flag: quote a value with spaces.\n${USAGE}`,
      );
    }
    const name = arg.slice(2);
    const takesValue = valueFlags.includes(name);
    if (!takesValue && !switches.includes(name)) {
      throw new Error(`${arg} is not a flag of this command.\n${USAGE}`);
    }
    if (!takesValue) continue;
    const value = rest[index + 1];
    if (value === undefined || value.startsWith('--')) {
      const refusal = DAY_FLAGS.includes(name)
        ? `${arg} needs a day as YYYY-MM-DD.`
        : `Missing required input: ${arg}`;
      throw new Error(`${refusal}\n${USAGE}`);
    }
    index += 1;
  }
}

interface EnsurePlatformOperatorExistingInput {
  db: TenancyWriter;
}

/** No changing command creates the identity implicitly: setup is its own explicit step. */
async function ensurePlatformOperatorExisting({
  db,
}: EnsurePlatformOperatorExistingInput): Promise<PlatformOperator> {
  const operator = await db.query.user.findFirst({
    where: eq(user.email, PLATFORM_OPERATOR_EMAIL),
  });
  if (!operator) {
    throw new NotFoundError(
      'Platform Operator identity not set up: run "operator setup-identity" first.',
    );
  }
  return operator;
}

if (import.meta.main) {
  const { env } = await import('@church/env/server');
  const { flushErrorReports, initErrorReporting } = await import(
    '@/modules/core/infrastructure/services/sentry-error-reporter'
  );
  const db = createDb();
  const argv = process.argv.slice(2);
  const objectStorage = new S3ObjectStorage({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    bucket: env.S3_BUCKET,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    publicUrl: env.STORAGE_PUBLIC_URL,
  });
  const billing = buildOperatorBilling({
    db,
    churchIdentity: new DbChurchIdentitySnapshotter({
      churchRepository: new DrizzleChurchRepository({ db }),
      objectStorage,
    }),
  });
  // Called only by the commands that need it, since a bad setting throws.
  const billingChoice = () =>
    selectBillingProvider({
      setting: env.BILLING_PROVIDER,
      environment: env.CHURCH_ENVIRONMENT,
      asaas: {
        apiKey: env.ASAAS_API_KEY,
        webhookToken: env.ASAAS_WEBHOOK_TOKEN,
      },
    });
  // Only the simulate commands need it: the other commands run whatever it is set to.
  let paymentProvider: OperatorPaymentProvider | undefined;
  if (argv[0] === 'simulate-payment' || argv[0] === 'simulate-invoice') {
    const { provider } = billingChoice();
    if (provider === 'fake') {
      const fake = buildFakePaymentProvider({ database: db });
      const recorder = new PaymentHintRecorder({
        paymentProvider: fake,
        paymentHintRepository: new DrizzlePaymentHintRepository({ db }),
      });
      const fakeInvoices = buildFakeInvoiceProvider({ database: db });
      paymentProvider = { provider, fake, fakeInvoices, recorder };
    } else {
      paymentProvider = { provider };
    }
  }
  let asaas: OperatorAsaas | undefined;
  if (argv[0] === 'register-payment-webhook') {
    const choice = billingChoice();
    asaas =
      choice.provider === 'asaas'
        ? {
            client: buildAsaasClient(choice),
            webhookToken: choice.webhookToken,
          }
        : undefined;
  }
  const readsInvoices = [
    'issue-invoice',
    'cancel-invoice',
    'billing-status',
  ].includes(argv[0] ?? '');
  const invoiceProvider = readsInvoices
    ? (buildInvoiceProvider({ choice: billingChoice(), database: db })
        ?.provider ?? null)
    : null;
  // Only these need the server's wiring, built as the server builds it; no
  // other command depends on it. A payment the Waiver applies may report an
  // anomaly, so its reports are sent.
  const wired = ['waive', 'delete-account', 'reassign-owner'].includes(
    argv[0] ?? '',
  );
  if (argv[0] === 'waive') {
    initErrorReporting({
      dsn: env.SENTRY_DSN,
      enabled: env.ERROR_REPORTING_ENABLED,
      environment: env.CHURCH_ENVIRONMENT,
      revision: env.APP_REVISION,
    });
  }
  const root = wired
    ? (await import('@/main/di/composition-root')).createCompositionRoot({
        db,
        objectStorage,
      })
    : undefined;
  const exit = async (code: number) => {
    await flushErrorReports();
    process.exit(code);
  };
  db.execute<{ database: string; role: string }>(
    sql.raw(CONNECTED_IDENTITY_QUERY),
  )
    .then(({ rows: [identity] }) =>
      runOperatorCommand({
        db,
        argv,
        billing,
        accountDeletion: root?.operatorAccountDeletion,
        ownerReassigner: root?.ownerReassigner,
        connected: {
          environment: env.CHURCH_ENVIRONMENT,
          database: identity?.database ?? '',
          role: identity?.role ?? '',
        },
        paymentProvider,
        asaas,
        invoiceProvider,
        waiver: root?.billWaiver,
      }),
    )
    .then(() => exit(0))
    .catch((error) => {
      console.error('❌', error instanceof Error ? error.message : error);
      return exit(1);
    });
}
