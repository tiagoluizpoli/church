import { createDb, type TenancyWriter, user } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { S3ObjectStorage } from '@lunalabs/file-storage';
import { now } from '@lunalabs/time';
import { eq, sql } from 'drizzle-orm';
import { announceTerms } from './announce-terms';
import {
  assertConnectedTo,
  CONNECTED_IDENTITY_QUERY,
  type ConnectedEnvironment,
} from './connected-environment';
import { deleteAccountCommand } from './delete-account';
import {
  ensurePlatformOperator,
  PLATFORM_OPERATOR_EMAIL,
  type PlatformOperator,
} from './ensure-platform-operator';
import { buildOperatorBilling } from './operator-billing';
import {
  type ProvisionChurchResult,
  provisionChurch,
} from './provision-church';
import { registerPaymentWebhook } from './register-payment-webhook';
import { retentionStatus } from './retention-status';
import { setPrice } from './set-price';
import { SIMULATED_PAYMENT_EVENTS, simulatePayment } from './simulate-payment';
import {
  buildAsaasClient,
  buildFakePaymentProvider,
  selectBillingProvider,
} from '@/main/di/billing-provider';
import type { BillingProviderSetting } from '@/main/di/billing-provider.types';
import { PaymentHintRecorder } from '@/modules/billing/application/payment-hint-recorder';
import type { IBillingAnnouncements } from '@/modules/billing/domain/contracts/application/billing-announcements';
import type { IPaymentHintRecorder } from '@/modules/billing/domain/contracts/application/payment-hint-recorder';
import type { FakePaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/fake-payment-provider';
import { DrizzlePaymentHintRepository } from '@/modules/billing/infrastructure/repositories/drizzle-payment-hint.repository';
import type { AsaasApi } from '@/modules/billing/infrastructure/services/asaas-client.types';
import { DbChurchIdentitySnapshotter } from '@/modules/core/application/db-church-identity-snapshotter';
import type { OperatorAccountDeletion } from '@/modules/core/domain/contracts/application/account-deletion-manager';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';

const OPERATOR_ENVIRONMENTS = ['development', 'staging', 'production'] as const;
type OperatorEnvironment = (typeof OPERATOR_ENVIRONMENTS)[number];

const USAGE = [
  'Usage:',
  '  operator setup-identity --environment <env>',
  '  operator provision-church --environment <env> --name <name> [--slug <slug>] --admin-email <email> [--base-url <url>]',
  '  operator set-price --environment <env> --module <module> --range <1-6> --reais <whole reais> --effective-from <UTC instant>',
  '  operator announce-terms --environment <env> --version <version> --effective-from <UTC instant>',
  `  operator simulate-payment --environment <env> --church <slug or id> --month <yyyy-MM> --event <${SIMULATED_PAYMENT_EVENTS.join('|')}> [--paid-on <yyyy-MM-dd> with confirm] [--on <yyyy-MM-dd> with refund]`,
  '  operator register-payment-webhook --environment <env> --base-url <https server address> --alert-email <email>',
  '  operator retention-status --environment <env>',
  '  operator delete-account --environment <env> (--email <email> | --user-id <id>) [--confirm <User ID>] [--delete-churches <id>[,<id>]]',
].join('\n');

export interface RunOperatorCommandInput {
  db: TenancyWriter;
  argv: string[];
  /** The environment label and database identity this process is actually connected to. */
  connected: ConnectedEnvironment;
  /** The price and Terms commands: they write and queue their Notifications together. */
  billing: IBillingAnnouncements;
  /** The BILLING_PROVIDER this process runs with; simulate-payment needs the fake. Unset is not the fake. */
  paymentProvider?: OperatorPaymentProvider;
  /** Set only when BILLING_PROVIDER=asaas; unset refuses register-payment-webhook. */
  asaas?: OperatorAsaas;
  /** delete-account: the server's own Account deletion. Absent, that command refuses. */
  accountDeletion?: OperatorAccountDeletion;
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

function parseFlags({ argv }: ParseFlagsInput): Map<string, string> {
  const flags = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const value = argv[index + 1];
    if (arg?.startsWith('--') && value !== undefined) {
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
  paymentProvider,
  asaas,
  accountDeletion,
}: RunOperatorCommandInput): Promise<ProvisionChurchResult | undefined> {
  const [command, ...rest] = argv;
  const flags = parseFlags({ argv: rest });

  if (command === 'setup-identity') {
    const [requested] = requireFlags({ flags, names: ['environment'] });
    assertTarget({ requested: requested as string, connected });
    const operator = await ensurePlatformOperator({ db });
    console.log(`Platform Operator identity ready: ${operator.id}`);
    return undefined;
  }

  if (command === 'provision-church') {
    const [requested, churchName, adminEmail] = requireFlags({
      flags,
      names: ['environment', 'name', 'admin-email'],
    }) as [string, string, string];
    const churchSlug = flags.get('slug');
    assertTarget({ requested, connected });

    const operator = await ensurePlatformOperatorExisting({ db });
    return await provisionChurch({
      db,
      churchName,
      churchSlug,
      adminEmail,
      operatorUserId: operator.id,
      baseUrl: flags.get('base-url'),
    });
  }

  if (command === 'set-price') {
    const [requested, module, range, reais, effectiveFrom] = requireFlags({
      flags,
      names: ['environment', 'module', 'range', 'reais', 'effective-from'],
    }) as [string, string, string, string, string];
    assertTarget({ requested, connected });
    const told = await setPrice({
      billing,
      module,
      range,
      reais,
      effectiveFrom,
    });
    console.log(
      `Price set: ${module}, Member Range ${range}, R$ ${reais} from ${effectiveFrom}. Churches told: ${told}.`,
    );
    return undefined;
  }

  if (command === 'announce-terms') {
    const [requested, version, effectiveFrom] = requireFlags({
      flags,
      names: ['environment', 'version', 'effective-from'],
    }) as [string, string, string];
    assertTarget({ requested, connected });
    const told = await announceTerms({ billing, version, effectiveFrom });
    console.log(
      `Terms version ${version} announced, effective from ${effectiveFrom}. Churches told: ${told}.`,
    );
    return undefined;
  }

  if (command === 'simulate-payment') {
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

  if (command === 'register-payment-webhook') {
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
    });
    console.log(
      `Payment webhook ${webhook.id} registered for ${webhook.url} (${webhook.sendType}).`,
    );
    return undefined;
  }

  if (command === 'retention-status') {
    const [requested] = requireFlags({ flags, names: ['environment'] });
    assertTarget({ requested: requested as string, connected });
    const lines = await retentionStatus({ db, at: now() });
    for (const line of lines) {
      console.log(line);
    }
    return undefined;
  }

  if (command === 'delete-account') {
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

interface EnsurePlatformOperatorExistingInput {
  db: TenancyWriter;
}

/** Provisioning never creates the identity implicitly: setup is its own explicit step. */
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
  // Only simulate-payment needs it: the other commands run whatever it is set to.
  let paymentProvider: OperatorPaymentProvider | undefined;
  if (argv[0] === 'simulate-payment') {
    const { provider } = selectBillingProvider({
      setting: env.BILLING_PROVIDER,
      environment: env.CHURCH_ENVIRONMENT,
      asaas: {
        apiKey: env.ASAAS_API_KEY,
        webhookToken: env.ASAAS_WEBHOOK_TOKEN,
      },
    });
    if (provider === 'fake') {
      const fake = buildFakePaymentProvider({ database: db });
      const recorder = new PaymentHintRecorder({
        paymentProvider: fake,
        paymentHintRepository: new DrizzlePaymentHintRepository({ db }),
      });
      paymentProvider = { provider, fake, recorder };
    } else {
      paymentProvider = { provider };
    }
  }
  let asaas: OperatorAsaas | undefined;
  if (argv[0] === 'register-payment-webhook') {
    const choice = selectBillingProvider({
      setting: env.BILLING_PROVIDER,
      environment: env.CHURCH_ENVIRONMENT,
      asaas: {
        apiKey: env.ASAAS_API_KEY,
        webhookToken: env.ASAAS_WEBHOOK_TOKEN,
      },
    });
    asaas =
      choice.provider === 'asaas'
        ? {
            client: buildAsaasClient(choice),
            webhookToken: choice.webhookToken,
          }
        : undefined;
  }
  // delete-account runs the server's own deletion, wired as the server wires
  // it. Only for that command, so no other one depends on the server's wiring.
  const [command] = process.argv.slice(2);
  let operatorAccountDeletion: OperatorAccountDeletion | undefined;
  if (command === 'delete-account') {
    const { createCompositionRoot } = await import(
      '@/main/di/composition-root'
    );
    const root = createCompositionRoot({ db, objectStorage });
    operatorAccountDeletion = root.operatorAccountDeletion;
  }
  db.execute<{ database: string; role: string }>(
    sql.raw(CONNECTED_IDENTITY_QUERY),
  )
    .then(({ rows: [identity] }) =>
      runOperatorCommand({
        db,
        argv,
        billing,
        accountDeletion: operatorAccountDeletion,
        connected: {
          environment: env.CHURCH_ENVIRONMENT,
          database: identity?.database ?? '',
          role: identity?.role ?? '',
        },
        paymentProvider,
        asaas,
      }),
    )
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('❌', error instanceof Error ? error.message : error);
      process.exit(1);
    });
}
