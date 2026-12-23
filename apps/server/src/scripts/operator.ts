import { createDb, type TenancyWriter, user } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { S3ObjectStorage } from '@lunalabs/file-storage';
import { eq, sql } from 'drizzle-orm';
import { announceTerms } from './announce-terms';
import {
  assertConnectedTo,
  CONNECTED_IDENTITY_QUERY,
  type ConnectedEnvironment,
} from './connected-environment';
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
import { setPrice } from './set-price';
import type { IBillingAnnouncements } from '@/modules/billing/domain/contracts/application/billing-announcements';
import { DbChurchIdentitySnapshotter } from '@/modules/core/application/db-church-identity-snapshotter';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';

const OPERATOR_ENVIRONMENTS = ['development', 'staging', 'production'] as const;
type OperatorEnvironment = (typeof OPERATOR_ENVIRONMENTS)[number];

const REASON_MAX_LENGTH = 500;

const USAGE = [
  'Usage:',
  '  operator setup-identity --environment <env>',
  '  operator provision-church --environment <env> --name <name> [--slug <slug>] --admin-email <email> [--base-url <url>] --reason <why>',
  '  operator set-price --environment <env> --module <module> --range <1-6> --reais <whole reais> --effective-from <UTC instant> --reason <why>',
  '  operator announce-terms --environment <env> --version <version> --effective-from <UTC instant> --reason <why>',
  '',
  'Run setup-identity first: every other command refuses until it has run.',
  `--reason: why, up to ${REASON_MAX_LENGTH} characters, kept for good. Never a name, CPF, CNPJ or contact.`,
].join('\n');

export interface RunOperatorCommandInput {
  db: TenancyWriter;
  argv: string[];
  /** The environment label and database identity this process is actually connected to. */
  connected: ConnectedEnvironment;
  /** The price and Terms commands: they write and queue their Notifications together. */
  billing: IBillingAnnouncements;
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
    });
  }

  if (command === 'set-price') {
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

  throw new Error(`Unknown command "${command ?? ''}".\n${USAGE}`);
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
  const db = createDb();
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
  db.execute<{ database: string; role: string }>(
    sql.raw(CONNECTED_IDENTITY_QUERY),
  )
    .then(({ rows: [identity] }) =>
      runOperatorCommand({
        db,
        argv: process.argv.slice(2),
        billing,
        connected: {
          environment: env.CHURCH_ENVIRONMENT,
          database: identity?.database ?? '',
          role: identity?.role ?? '',
        },
      }),
    )
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('❌', error instanceof Error ? error.message : error);
      process.exit(1);
    });
}
