import {
  bill,
  charge,
  church,
  churchModule,
  createChurch,
  invitation,
  operatorAction,
  organization,
  outboxMessage,
  priceTable,
  serviceInvoice,
  termsVersion,
  user,
} from '@church/db';
import {
  parseCalendarDay,
  parseInstant,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import { count, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildFakePaymentProvider } from '@/main/di/billing-provider';
import { PaymentHintRecorder } from '@/modules/billing/application/payment-hint-recorder';
import { DrizzlePaymentHintRepository } from '@/modules/billing/infrastructure/repositories/drizzle-payment-hint.repository';
import { AsaasClient } from '@/modules/billing/infrastructure/services/asaas-client';
import { DbFakeInvoiceProvider } from '@/modules/billing/infrastructure/services/fake-invoice-provider';
import type { DbFakePaymentProvider } from '@/modules/billing/infrastructure/services/fake-payment-provider';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { PLATFORM_OPERATOR_EMAIL } from '@/scripts/ensure-platform-operator';
import {
  type OperatorAsaas,
  type OperatorPaymentProvider,
  runOperatorCommand,
} from '@/scripts/operator';
import { buildOperatorBilling } from '@/scripts/operator-billing';
import {
  PAYMENT_WEBHOOK_EVENTS,
  PIX_AUTOMATIC_WEBHOOK_EVENTS,
  registerPaymentWebhook,
} from '@/scripts/register-payment-webhook';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import {
  AsaasDocsServer,
  DOCS_API_KEY,
  DOCS_WEBHOOK_TOKEN,
} from '@/tests/modules/billing/infrastructure/services/asaas-docs-server';
import { RecordingErrorReporter } from '@/tests/test-support/bill-issuer';
import {
  actionsOf,
  buildModuleChurches,
  buildPerson,
  CHURCH,
  neverTurnedOn,
  OTHER_CHURCH,
} from '@/tests/test-support/church-modules';
import { insertBill } from '@/tests/test-support/invoice-bills';
import { MADE_UP_TAX_VALUES } from '@/tests/test-support/invoice-tax-values';
import { operatorBilling } from '@/tests/test-support/operator-billing';
import {
  billStateOf,
  buildPayments,
  hintsStored,
  PAYER_PROFILE,
} from '@/tests/test-support/payments';

const PROVISION = [
  'provision-church',
  '--environment',
  'staging',
  '--name',
  'First Church',
  '--slug',
  'first-church',
  '--admin-email',
  'admin@first-church.test',
  '--reason',
  'Test: provision a Church',
];

/** A reason one character too long. */
const LONG_REASON = 'x'.repeat(501);

/** Planted inside the change, after its Operator Action: queueing a Notification fails. */
const billingThatFailsToQueue = buildOperatorBilling({
  db: testDb,
  churchIdentity: {
    snapshot: async () => {
      throw new Error('Planted: the Notification cannot be queued.');
    },
  },
});

interface RunInput {
  argv: string[];
  billing?: typeof operatorBilling;
  runtimeEnvironment?: string;
  // The database and role the connection reports; church_<runtimeEnvironment> by default.
  connectedAs?: string;
  // The role alone, when it differs from the database; connectedAs by default.
  connectedRole?: string;
  paymentProvider?: OperatorPaymentProvider;
  asaas?: OperatorAsaas;
}

function run({
  argv,
  billing = operatorBilling,
  runtimeEnvironment = 'staging',
  connectedAs = `church_${runtimeEnvironment}`,
  connectedRole = connectedAs,
  paymentProvider,
  asaas,
}: RunInput) {
  return runOperatorCommand({
    db: testDb,
    billing,
    argv,
    connected: {
      environment: runtimeEnvironment,
      database: connectedAs,
      role: connectedRole,
    },
    paymentProvider,
    asaas,
  });
}

async function countRows() {
  const [users] = await testDb.select({ value: count() }).from(user);
  const [churches] = await testDb.select({ value: count() }).from(organization);
  return { users: users?.value, churches: churches?.value };
}

const operatorActions = () => testDb.select().from(operatorAction);

const setupIdentity = () =>
  run({ argv: ['setup-identity', '--environment', 'staging'] });

/** The Platform Operator's User id, once setup-identity has run. */
async function operatorId(): Promise<string> {
  const [row] = await testDb
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, PLATFORM_OPERATOR_EMAIL));
  return row?.id ?? '';
}

describe('operator commands', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('sets up the Platform Operator identity once, without demo users', async () => {
    await run({ argv: ['setup-identity', '--environment', 'staging'] });
    await run({ argv: ['setup-identity', '--environment', 'staging'] });

    const rows = await testDb.select().from(user);
    expect(rows.map((row) => row.email)).toEqual([PLATFORM_OPERATOR_EMAIL]);
    expect(await operatorActions()).toEqual([]);
  });

  it('provisions a Church with a pending first ChurchAdmin invitation', async () => {
    await run({ argv: ['setup-identity', '--environment', 'staging'] });

    const result = await run({ argv: PROVISION });

    const [row] = await testDb
      .select()
      .from(invitation)
      .where(eq(invitation.id, result?.invitationId ?? ''));
    expect(row).toMatchObject({
      email: 'admin@first-church.test',
      offeredAccessRole: 'admin',
      status: 'pending',
    });
  });

  it.each([
    ['America/Sao_Paulo without --timezone', PROVISION, 'America/Sao_Paulo'],
    [
      'the --timezone it is given',
      [...PROVISION, '--timezone', 'America/Manaus'],
      'America/Manaus',
    ],
  ])('provisions a Church in %s', async (_case, argv, timezone) => {
    await setupIdentity();

    await run({ argv });

    const rows = await testDb
      .select({ timezone: church.timezone })
      .from(church);
    expect(rows).toEqual([{ timezone }]);
  });

  it('provision-church writes one Operator Action, its reason trimmed', async () => {
    await setupIdentity();

    const result = await run({
      argv: [...PROVISION.slice(0, -1), '  Test: provision a Church  '],
    });

    expect(await operatorActions()).toEqual([
      {
        id: expect.any(String),
        at: expect.any(Date),
        operatorId: await operatorId(),
        churchId: result?.church.id,
        churchName: 'First Church',
        kind: 'church_provisioned',
        reason: 'Test: provision a Church',
        before: {},
        after: {
          churchId: result?.church.id,
          name: 'First Church',
          slug: 'first-church',
          invitationId: result?.invitationId,
        },
      },
    ]);
  });

  it('provision-church run twice with one slug writes one record, then refuses with none', async () => {
    await setupIdentity();
    await run({ argv: PROVISION });

    await expect(run({ argv: PROVISION })).rejects.toThrow(/already taken/);

    expect(await countRows()).toEqual({ users: 1, churches: 1 });
    expect((await operatorActions()).map(({ kind }) => kind)).toEqual([
      'church_provisioned',
    ]);
  });

  it.each([
    ['no reason', PROVISION.slice(0, -2), /--reason/],
    ['a blank reason', [...PROVISION.slice(0, -1), '   '], /--reason/],
    [
      'a flag where the reason goes',
      ['provision-church', '--reason', ...PROVISION.slice(1, -2)],
      /Missing required input: --reason/,
    ],
    [
      'a reason over 500 characters',
      [...PROVISION.slice(0, -1), LONG_REASON],
      /--reason must be at most 500 characters/,
    ],
    [
      'a time zone that does not exist',
      [...PROVISION, '--timezone', 'America/Sao_Paulo2'],
      /--timezone must be an IANA name/,
    ],
    [
      'a fixed offset as a time zone',
      [...PROVISION, '--timezone', '-03:00'],
      /--timezone must be an IANA name/,
    ],
    [
      'a --timezone without a value',
      [...PROVISION, '--timezone'],
      /Missing required input: --timezone/,
    ],
  ])('provision-church refuses %s, changing nothing', async (_case, argv, message) => {
    await setupIdentity();

    await expect(run({ argv })).rejects.toThrow(message);

    expect(await countRows()).toEqual({ users: 1, churches: 0 });
    expect(await operatorActions()).toEqual([]);
  });

  it('refuses to provision before the identity is set up', async () => {
    await expect(run({ argv: PROVISION })).rejects.toThrow(/setup-identity/);
    expect(await countRows()).toEqual({ users: 0, churches: 0 });
  });

  it.each([
    ['an environment other than the one connected', 'production', 'staging'],
    ['an unknown environment', 'qa', 'qa'],
    ['local', 'local', 'local'],
  ])('refuses %s before writing', async (_label, requested, runtime) => {
    await expect(
      run({
        argv: ['setup-identity', '--environment', requested],
        runtimeEnvironment: runtime,
      }),
    ).rejects.toThrow(/Refusing target/);
    expect(await countRows()).toEqual({ users: 0, churches: 0 });
  });

  it.each([
    ['setup-identity', ['setup-identity', '--environment', 'staging']],
    ['provision-church', PROVISION],
  ])('%s refuses a staging label whose connection reaches church_production', async (_command, argv) => {
    await expect(
      run({ argv, connectedAs: 'church_production' }),
    ).rejects.toThrow(/connected to database "church_production"/);
    expect(await countRows()).toEqual({ users: 0, churches: 0 });
  });

  it.each([
    ['development', 'development', 'church_development'],
    ['modules', 'development', 'church_modules'],
  ])('runs on %s labelled %s and connected to %s', async (requested, runtime, connectedAs) => {
    await run({
      argv: ['setup-identity', '--environment', requested],
      runtimeEnvironment: runtime,
      connectedAs,
    });
    expect(await countRows()).toEqual({ users: 1, churches: 0 });
  });

  it.each([
    ['modules', 'staging', 'church_modules', 'church_modules'],
    ['modules', 'production', 'church_modules', 'church_modules'],
    ['modules', 'modules', 'church_modules', 'church_modules'],
    ['modules', 'development', 'church_development', 'church_development'],
    ['modules', 'development', 'church_modules', 'church_development'],
    ['modules', 'development', 'church_development', 'church_modules'],
    ['modules', 'development', 'church_staging', 'church_staging'],
    ['development', 'development', 'church_modules', 'church_modules'],
  ])('refuses %s labelled %s on database %s as role %s before writing', async (requested, runtime, connectedAs, connectedRole) => {
    await expect(
      run({
        argv: ['setup-identity', '--environment', requested],
        runtimeEnvironment: runtime,
        connectedAs,
        connectedRole,
      }),
    ).rejects.toThrow(/Refusing target/);
    expect(await countRows()).toEqual({ users: 0, churches: 0 });
  });

  it.each([
    ['setup-identity'],
    ['provision-church'],
    ['set-price'],
    ['announce-terms'],
    ['simulate-payment'],
    ['simulate-invoice'],
    ['register-payment-webhook'],
    ['retention-status'],
    ['grant-courtesy'],
    ['end-courtesy'],
    ['waive'],
    ['issue-invoice'],
    ['cancel-invoice'],
    ['billing-status'],
    ['reassign-owner'],
    ['delete-account'],
  ])('%s refuses a flag it does not know, by name, before writing', async (command) => {
    await expect(
      run({
        argv: [command, '--environment', 'staging', '--time-zone', 'UTC'],
      }),
    ).rejects.toThrow('--time-zone is not a flag of this command.');
    expect(await countRows()).toEqual({ users: 0, churches: 0 });
  });

  it('refuses a missing target or required input before writing', async () => {
    await expect(run({ argv: ['setup-identity'] })).rejects.toThrow(
      /--environment/,
    );
    await run({ argv: ['setup-identity', '--environment', 'staging'] });
    await expect(
      run({ argv: ['provision-church', '--environment', 'staging'] }),
    ).rejects.toThrow(/--name, --admin-email/);
    expect(await countRows()).toEqual({ users: 1, churches: 0 });
  });

  describe('set-price', () => {
    /** 15:00 UTC on 21 December 2026. */
    const NOW = parseInstant({ value: '2026-12-21T15:00:00.000Z' });
    const DAY_MS = 24 * 60 * 60 * 1000;
    const daysAfterNow = (days: number) =>
      new Date(Date.parse(NOW) + days * DAY_MS).toISOString();

    const setPrice = (overrides: Record<string, string> = {}) => {
      const flags = {
        environment: 'staging',
        module: 'scheduling',
        range: '2',
        reais: '119',
        'effective-from': daysAfterNow(30),
        reason: 'Test: set a price',
        ...overrides,
      };
      return run({
        argv: [
          'set-price',
          ...Object.entries(flags).flatMap(([name, value]) => [
            `--${name}`,
            value,
          ]),
        ],
      });
    };

    const prices = () => testDb.select().from(priceTable);

    beforeEach(async () => {
      setTestClock({ instant: NOW });
      await setupIdentity();
    });

    it('writes one Operator Action, superseding no row of that Range', async () => {
      await setPrice();

      expect(await operatorActions()).toEqual([
        {
          id: expect.any(String),
          at: new Date(NOW),
          operatorId: await operatorId(),
          churchId: null,
          churchName: null,
          kind: 'price_set',
          reason: 'Test: set a price',
          before: {},
          after: {
            module: 'scheduling',
            memberRange: 2,
            priceReais: 119,
            effectiveFrom: '2027-01-20T15:00:00.000Z',
          },
        },
      ]);
    });

    it('takes a reason of exactly 500 characters', async () => {
      await setPrice({ reason: 'x'.repeat(500) });

      expect((await operatorActions()).map(({ reason }) => reason)).toEqual([
        'x'.repeat(500),
      ]);
    });

    it('writes no record when its change fails: the same row twice', async () => {
      await setPrice();

      await expect(setPrice({ reais: '129' })).rejects.toThrow();

      expect((await prices()).map(({ priceReais }) => priceReais)).toEqual([
        119,
      ]);
      expect((await operatorActions()).map(({ kind }) => kind)).toEqual([
        'price_set',
      ]);
    });

    it.each([
      ['no reason', { reason: '' }, /--reason/],
      ['a blank reason', { reason: '   ' }, /--reason/],
      [
        'a reason over 500 characters',
        { reason: LONG_REASON },
        /--reason must be at most 500 characters/,
      ],
    ])('refuses %s, writing nothing', async (_case, overrides, message) => {
      await expect(setPrice(overrides)).rejects.toThrow(message);
      expect(await prices()).toEqual([]);
      expect(await operatorActions()).toEqual([]);
    });

    it('refuses before the identity is set up, writing nothing', async () => {
      await truncateAll();

      await expect(setPrice()).rejects.toThrow(/setup-identity/);
      expect(await prices()).toEqual([]);
    });

    it('adds a price effective 30 days from now, announced now', async () => {
      await setPrice();

      expect(await prices()).toEqual([
        {
          id: expect.any(String),
          module: 'scheduling',
          memberRange: 2,
          priceReais: 119,
          effectiveFrom: new Date('2027-01-20T15:00:00.000Z'),
          announcedAt: new Date(NOW),
        },
      ]);
    });

    it('refuses an effective date less than 30 days from now, writing nothing', async () => {
      await expect(
        setPrice({ 'effective-from': daysAfterNow(29) }),
      ).rejects.toThrow(/30 days/);
      await expect(
        setPrice({
          'effective-from': new Date(
            Date.parse(NOW) + 30 * DAY_MS - 1000,
          ).toISOString(),
        }),
      ).rejects.toThrow(/30 days/);
      expect(await prices()).toEqual([]);
    });

    it.each([
      ['a Module that is not paid', { module: 'core' }, /--module/],
      ['a Member Range that does not exist', { range: '7' }, /--range/],
      ['a price that is not whole reais', { reais: '99.90' }, /--reais/],
      ['no price', { reais: '0' }, /--reais/],
      [
        'a time that is not UTC',
        { 'effective-from': '2027-02-01T00:00:00-03:00' },
        /--effective-from/,
      ],
      [
        'the wrong environment',
        { environment: 'production' },
        /Refusing target/,
      ],
    ])('refuses %s, writing nothing', async (_case, overrides, message) => {
      await expect(setPrice(overrides)).rejects.toThrow(message);
      expect(await prices()).toEqual([]);
      expect(await operatorActions()).toEqual([]);
    });

    it('refuses a missing input', async () => {
      await expect(
        run({ argv: ['set-price', '--environment', 'staging'] }),
      ).rejects.toThrow(/--module, --range, --reais, --effective-from/);
    });

    it('refuses --reais given twice: a second value never wins silently', async () => {
      await expect(
        run({
          argv: [
            'set-price',
            '--environment',
            'staging',
            '--module',
            'scheduling',
            '--range',
            '2',
            '--reais',
            '119',
            '--effective-from',
            daysAfterNow(30),
            '--reason',
            'Test: set a price',
            '--reais',
            '1',
          ],
        }),
      ).rejects.toThrow('--reais is given twice.');
      expect(await prices()).toEqual([]);
      expect(await operatorActions()).toEqual([]);
    });
  });

  describe('the price-change and Terms Notifications', () => {
    /** 15:00 UTC on 21 December 2026, 12:00 in São Paulo. */
    const NOW = parseInstant({ value: '2026-12-21T15:00:00.000Z' });
    const DAY_MS = 24 * 60 * 60 * 1000;
    const daysAfterNow = (days: number) =>
      new Date(Date.parse(NOW) + days * DAY_MS).toISOString();
    /** 30 days from now: 12:00 on 20/01 in São Paulo, after January's Bill. */
    const EFFECTIVE_FROM = '2027-01-20T15:00:00.000Z';
    const NO_IDENTITY = { churchLogoUrl: null, churchAccent: null };

    const command = (
      name: string,
      flags: Record<string, string>,
      billing = operatorBilling,
    ) =>
      run({
        billing,
        argv: [
          name,
          '--environment',
          'staging',
          ...Object.entries({ reason: `Test: ${name}`, ...flags }).flatMap(
            ([flag, value]) => [`--${flag}`, value],
          ),
        ],
      });

    /** Each queued Notification as whom it is for, its kind and data, by Church and User. */
    const queued = async () => {
      const rows = await testDb.select().from(outboxMessage);
      return rows
        .map(({ payload }) => {
          const { to, kind, data } = payload as {
            to: { userId: string; churchId: string };
            kind: string;
            data: Record<string, unknown>;
          };
          return { to: to.userId, church: to.churchId, kind, data };
        })
        .sort((left, right) =>
          `${left.church}/${left.to}`.localeCompare(
            `${right.church}/${right.to}`,
          ),
        );
    };

    beforeEach(async () => {
      setTestClock({ instant: NOW });
      // Both Churches have Volunteer Scheduling on and 5 and 1 members: the
      // first Member Range, R$ 50. Olga owns the first, Ada and Abe are its
      // Admins and Fin holds Finance; Bea owns the other.
      await buildModuleChurches();
      await buildPerson({ key: 'fin', roles: ['finance'] });
      await setupIdentity();
    });

    it('set-price records the row it supersedes, in effect at its effective-from', async () => {
      await command('set-price', {
        module: 'scheduling',
        range: '1',
        reais: '59',
        'effective-from': EFFECTIVE_FROM,
      });

      expect(await operatorActions()).toEqual([
        {
          id: expect.any(String),
          at: new Date(NOW),
          operatorId: await operatorId(),
          churchId: null,
          churchName: null,
          kind: 'price_set',
          reason: 'Test: set-price',
          before: {
            module: 'scheduling',
            memberRange: 1,
            priceReais: 50,
            effectiveFrom: '2026-01-01T00:00:00.000Z',
          },
          after: {
            module: 'scheduling',
            memberRange: 1,
            priceReais: 59,
            effectiveFrom: EFFECTIVE_FROM,
          },
        },
      ]);
    });

    it.each([
      ['set-price', { module: 'scheduling', range: '1', reais: '59' }],
      ['announce-terms', { version: '2' }],
    ])('%s writes neither its change nor its record when a Notification fails after the record', async (name, flags) => {
      const pricesBefore = await testDb.select().from(priceTable);
      const versionsBefore = await testDb.select().from(termsVersion);

      await expect(
        command(
          name,
          { ...flags, 'effective-from': EFFECTIVE_FROM },
          billingThatFailsToQueue,
        ),
      ).rejects.toThrow(/Planted/);

      expect(await testDb.select().from(priceTable)).toEqual(pricesBefore);
      expect(await testDb.select().from(termsVersion)).toEqual(versionsBefore);
      expect(await operatorActions()).toEqual([]);
      expect(await queued()).toEqual([]);
    });

    it('set-price makes no change when its record cannot be written', async () => {
      const pricesBefore = await testDb.select().from(priceTable);

      // Past the operator script's check, the table's own refuses a blank reason.
      await expect(
        operatorBilling.announcePrice({
          module: 'scheduling',
          memberRange: 1,
          priceReais: 59,
          effectiveFrom: parseInstant({ value: EFFECTIVE_FROM }),
          announcedAt: NOW,
          operatorId: await operatorId(),
          reason: ' ',
        }),
      ).rejects.toThrow();

      expect(await testDb.select().from(priceTable)).toEqual(pricesBefore);
      expect(await operatorActions()).toEqual([]);
      expect(await queued()).toEqual([]);
    });

    it('announce-terms makes no change when its record cannot be written', async () => {
      const versionsBefore = await testDb.select().from(termsVersion);

      await expect(
        operatorBilling.announceTerms({
          version: '2',
          effectiveFrom: parseInstant({ value: EFFECTIVE_FROM }),
          announcedAt: NOW,
          operatorId: await operatorId(),
          reason: LONG_REASON,
        }),
      ).rejects.toThrow();

      expect(await testDb.select().from(termsVersion)).toEqual(versionsBefore);
      expect(await operatorActions()).toEqual([]);
      expect(await queued()).toEqual([]);
    });

    it('announce-terms writes one Operator Action, from the version in effect', async () => {
      await command('announce-terms', {
        version: '2',
        'effective-from': EFFECTIVE_FROM,
      });

      expect(await operatorActions()).toEqual([
        {
          id: expect.any(String),
          at: new Date(NOW),
          operatorId: await operatorId(),
          churchId: null,
          churchName: null,
          kind: 'terms_announced',
          reason: 'Test: announce-terms',
          before: { version: '1' },
          after: { version: '2', effectiveFrom: EFFECTIVE_FROM },
        },
      ]);
    });

    it.each([
      ['no reason', { reason: '' }, /--reason/],
      ['a blank reason', { reason: '   ' }, /--reason/],
      [
        'a reason over 500 characters',
        { reason: LONG_REASON },
        /--reason must be at most 500 characters/,
      ],
    ])('announce-terms refuses %s, changing nothing', async (_case, overrides, message) => {
      const versionsBefore = await testDb.select().from(termsVersion);

      await expect(
        command('announce-terms', {
          version: '2',
          'effective-from': EFFECTIVE_FROM,
          ...overrides,
        }),
      ).rejects.toThrow(message);

      expect(await testDb.select().from(termsVersion)).toEqual(versionsBefore);
      expect(await operatorActions()).toEqual([]);
      expect(await queued()).toEqual([]);
    });

    it('set-price tells the Owner and Finance of each Church with the Module on in that Range what it pays from which Bill', async () => {
      await command('set-price', {
        module: 'scheduling',
        range: '1',
        reais: '59',
        'effective-from': EFFECTIVE_FROM,
      });

      const data = {
        module: 'scheduling',
        memberRange: { from: 0, upTo: 150 },
        priceReais: 59,
        previousPriceReais: 50,
        firstBillOn: '2027-02-01',
        ...NO_IDENTITY,
      };
      expect(await queued()).toEqual([
        { to: 'fin', church: CHURCH, kind: 'price_change', data },
        { to: 'olga', church: CHURCH, kind: 'price_change', data },
        { to: 'bea', church: OTHER_CHURCH, kind: 'price_change', data },
      ]);
    });

    it('set-price tells no Church in another Range, nor one without the Module on, and still adds the price', async () => {
      await neverTurnedOn(OTHER_CHURCH);

      await command('set-price', {
        module: 'scheduling',
        range: '2',
        reais: '109',
        'effective-from': EFFECTIVE_FROM,
      });
      expect(await queued()).toEqual([]);

      await command('set-price', {
        module: 'scheduling',
        range: '1',
        reais: '59',
        'effective-from': daysAfterNow(31),
      });
      expect((await queued()).map(({ to }) => to)).toEqual(['fin', 'olga']);
      const added = await testDb
        .select({ priceReais: priceTable.priceReais })
        .from(priceTable)
        .where(eq(priceTable.announcedAt, new Date(NOW)));
      expect(
        added.map(({ priceReais }) => priceReais).sort((a, b) => a - b),
      ).toEqual([59, 109]);
    });

    it('set-price refuses an effective date 29 days from now, queueing nothing', async () => {
      await expect(
        command('set-price', {
          module: 'scheduling',
          range: '1',
          reais: '59',
          'effective-from': daysAfterNow(29),
        }),
      ).rejects.toThrow(/30 days/);
      expect(await queued()).toEqual([]);
    });

    it('announce-terms adds the version and tells only the Owner of every Church, a paid Module on or not', async () => {
      // The Terms govern every later turn-on, so a Church with nothing on is told too.
      await neverTurnedOn(OTHER_CHURCH);

      await command('announce-terms', {
        version: '2',
        'effective-from': EFFECTIVE_FROM,
      });

      expect(
        await testDb
          .select()
          .from(termsVersion)
          .where(eq(termsVersion.version, '2')),
      ).toEqual([
        {
          version: '2',
          announcedAt: new Date(NOW),
          effectiveFrom: new Date(EFFECTIVE_FROM),
        },
      ]);
      const data = {
        version: '2',
        effectiveFrom: EFFECTIVE_FROM,
        churchTimezone: 'America/Sao_Paulo',
        moment: 'announced',
        ...NO_IDENTITY,
      };
      expect(await queued()).toEqual([
        { to: 'olga', church: CHURCH, kind: 'terms_version', data },
        { to: 'bea', church: OTHER_CHURCH, kind: 'terms_version', data },
      ]);
    });

    it.each([
      [
        'an effective date 29 days from now',
        { 'effective-from': daysAfterNow(29) },
        /30 days/,
      ],
      [
        'an effective date a second short of 30 days',
        {
          'effective-from': new Date(
            Date.parse(NOW) + 30 * DAY_MS - 1000,
          ).toISOString(),
        },
        /30 days/,
      ],
      ['a version that exists already', { version: '1' }, /exists already/],
      ['a version with spaces', { version: 'v 2' }, /--version/],
      [
        'a time that is not UTC',
        { 'effective-from': '2027-02-01T00:00:00-03:00' },
        /--effective-from/,
      ],
    ])('announce-terms refuses %s, writing and queueing nothing', async (_case, overrides, message) => {
      const before = await testDb.select().from(termsVersion);

      await expect(
        command('announce-terms', {
          version: '2',
          'effective-from': EFFECTIVE_FROM,
          ...overrides,
        }),
      ).rejects.toThrow(message);

      expect(await testDb.select().from(termsVersion)).toEqual(before);
      expect(await queued()).toEqual([]);
      expect(await operatorActions()).toEqual([]);
    });

    it('announce-terms refuses a missing input', async () => {
      await expect(
        run({ argv: ['announce-terms', '--environment', 'staging'] }),
      ).rejects.toThrow(/--version, --effective-from/);
    });
  });

  describe('simulate-payment', () => {
    /** 12:00 in São Paulo on 15 March 2027: the fake's day is the 15th. */
    const NOW = parseInstant({ value: '2027-03-15T15:00:00.000Z' });
    const CHURCH_ID = 'aaaaaaa2-0000-4000-8000-000000000001';
    const SLUG = 'paying-church';
    const simulate = (event: string) => [
      'simulate-payment',
      '--environment',
      'staging',
      '--church',
      SLUG,
      '--month',
      '2027-03',
      '--event',
      event,
    ];
    /** March's Bill: R$ 100,00, made up, its charge's amount. */
    const BILL_ID = 'b111c0de-0000-4000-8000-0000000000a1';
    let fake: DbFakePaymentProvider;
    let chargeId: string;
    let paymentProvider: OperatorPaymentProvider;

    beforeEach(async () => {
      setTestClock({ instant: NOW });
      await createChurch({
        db: testDb,
        id: CHURCH_ID,
        name: 'Paying Church',
        slug: SLUG,
      });
      fake = buildFakePaymentProvider({ database: testDb });
      const { customer } = await fake.ensureCustomer({
        churchId: ChurchId.from(CHURCH_ID),
        customer: null,
        payer: { name: 'Paying Church', document: '11222333000181' },
      });
      ({ chargeId } = await fake.createCharge({
        customer,
        reference: BILL_ID,
        amountCents: 10_000,
        dueDay: parseCalendarDay({ value: '2027-03-10' }),
      }));
      await testDb.insert(bill).values({
        id: BILL_ID,
        churchId: CHURCH_ID,
        month: new Date('2027-03-01T00:00:00Z'),
        issuedAt: new Date('2027-03-01T03:00:00Z'),
        dueOn: new Date('2027-03-10T00:00:00Z'),
        memberCount: 40,
        memberRange: 1,
        memberRangeFrom: 0,
        memberRangeUpTo: 150,
        totalCentavos: 10_000,
        churchName: 'Paying Church',
        status: 'unpaid',
      });
      await testDb.insert(charge).values({
        billId: BILL_ID,
        provider: 'fake',
        reference: chargeId,
        kind: 'ordinary',
        state: 'payable',
        createdAt: new Date('2027-03-01T03:05:00Z'),
        stateReadAt: new Date('2027-03-01T03:05:00Z'),
      });
      paymentProvider = {
        provider: 'fake',
        fake,
        fakeInvoices: new DbFakeInvoiceProvider({ db: testDb }),
        recorder: new PaymentHintRecorder({
          paymentProvider: fake,
          paymentHintRepository: new DrizzlePaymentHintRepository({
            db: testDb,
          }),
        }),
      };
    });

    it.each([
      [undefined, 'unset'],
      [{ provider: 'off' }, 'off'],
      [{ provider: 'asaas' }, 'asaas'],
    ] as const)('is refused unless BILLING_PROVIDER=fake (%o), changing nothing', async (paymentProvider, named) => {
      await expect(
        run({ argv: simulate('confirm'), paymentProvider }),
      ).rejects.toThrow(
        `simulate-payment runs only with BILLING_PROVIDER=fake, not ${named}.`,
      );
      expect((await fake.getCharge({ chargeId }))?.state).toEqual({
        status: 'payable',
      });
      expect(await fake.listEvents({ chargeId })).toEqual([]);
    });

    it("confirms the month's charge, writing the event its webhook carries", async () => {
      // An operator exists, so a stray Operator Action could be written.
      await setupIdentity();
      const before = await operatorActions();
      await run({ argv: simulate('confirm'), paymentProvider });

      expect(await operatorActions()).toEqual(before);
      expect((await fake.getCharge({ chargeId }))?.state).toEqual({
        status: 'paid',
        paidOn: '2027-03-15',
      });
      const [event] = await fake.listEvents({ chargeId });
      expect(event?.type).toBe('confirmed');
      expect(
        await fake.parseWebhook({
          headers: {},
          body: { eventId: event?.eventId },
        }),
      ).toEqual({
        outcome: 'hint',
        hint: {
          eventId: event?.eventId,
          type: 'confirmed',
          target: { kind: 'charge', chargeId },
        },
      });
    });

    it('turns the Bill paid through the hint path: the fake charge, its hint, the process job', async () => {
      await run({ argv: simulate('confirm'), paymentProvider });

      expect(await hintsStored()).toEqual([
        {
          eventId: expect.any(String),
          type: 'confirmed',
          chargeReference: chargeId,
          churchId: CHURCH_ID,
          processed: null,
        },
      ]);
      expect(await billStateOf(BILL_ID)).toMatchObject({ status: 'unpaid' });

      setTestClock({
        instant: parseInstant({ value: '2027-03-16T13:00:00.000Z' }),
      });
      const job = buildPayments({
        provider: fake,
        errorReporter: new RecordingErrorReporter(),
      }).jobs.find(({ name }) => name === 'billing.process-payment-events');
      await job?.run();

      expect(await billStateOf(BILL_ID)).toEqual({
        status: 'paid',
        paidOn: '2027-03-15',
        paidWith: 'pix',
        paidLearntAt: '2027-03-16T13:00:00.000Z',
        backToUnpaid: false,
      });
      expect((await hintsStored())[0]?.processed).not.toBeNull();
    });

    it("fails, refunds and takes a chargeback on the fake's charge", async () => {
      await run({ argv: simulate('fail'), paymentProvider });
      expect((await fake.getCharge({ chargeId }))?.state).toEqual({
        status: 'payable',
      });

      await run({ argv: simulate('confirm'), paymentProvider });
      await run({ argv: simulate('refund'), paymentProvider });
      expect((await fake.getCharge({ chargeId }))?.state).toEqual({
        status: 'refunded',
        paidOn: '2027-03-15',
        refundedOn: '2027-03-15',
        refundedCents: 10_000,
        whole: true,
      });
      expect(
        (await fake.listEvents({ chargeId })).map(({ type }) => type),
      ).toEqual(['declined', 'confirmed', 'refunded']);
    });

    it('takes a chargeback request on a paid charge, which stays paid', async () => {
      await run({ argv: simulate('confirm'), paymentProvider });
      await run({ argv: simulate('chargeback'), paymentProvider });
      expect((await fake.getCharge({ chargeId }))?.state).toEqual({
        status: 'chargeback-requested',
        paidOn: '2027-03-15',
      });
    });

    it('loses a requested chargeback on "refund", as Asaas reports it refunded', async () => {
      await run({ argv: simulate('confirm'), paymentProvider });
      await run({ argv: simulate('chargeback'), paymentProvider });
      await run({ argv: simulate('refund'), paymentProvider });
      expect((await fake.getCharge({ chargeId }))?.state).toEqual({
        status: 'chargeback-lost',
        paidOn: '2027-03-15',
        lostOn: '2027-03-15',
      });
      expect(
        (await fake.listEvents({ chargeId })).map(({ type }) => type),
      ).toEqual(['confirmed', 'chargeback-requested', 'chargeback-lost']);
    });

    it('refuses an unknown event, a month with no charge and an unknown Church', async () => {
      await expect(
        run({ argv: simulate('pay'), paymentProvider }),
      ).rejects.toThrow(
        'The event must be one of confirm, fail, refund, chargeback, not "pay".',
      );
      const april = simulate('confirm').with(6, '2027-04');
      await expect(run({ argv: april, paymentProvider })).rejects.toThrow(
        `Church "${SLUG}" has no charge for its Bill of 2027-04.`,
      );
      const stranger = simulate('confirm').with(4, 'no-such-church');
      await expect(run({ argv: stranger, paymentProvider })).rejects.toThrow(
        'No Church "no-such-church".',
      );
      expect(await fake.listEvents({ chargeId })).toEqual([]);
    });

    it('confirms on the day --paid-on names, and refunds on the day --on names', async () => {
      await run({
        argv: [...simulate('confirm'), '--paid-on', '2027-03-11'],
        paymentProvider,
      });
      await run({
        argv: [...simulate('refund'), '--on', '2027-03-12'],
        paymentProvider,
      });

      expect((await fake.getCharge({ chargeId }))?.state).toEqual({
        status: 'refunded',
        paidOn: '2027-03-11',
        refundedOn: '2027-03-12',
        refundedCents: 10_000,
        whole: true,
      });
    });

    it('loses a requested chargeback on the day --on names', async () => {
      await run({ argv: simulate('confirm'), paymentProvider });
      await run({ argv: simulate('chargeback'), paymentProvider });
      await run({
        argv: [...simulate('refund'), '--on', '2027-03-14'],
        paymentProvider,
      });
      expect((await fake.getCharge({ chargeId }))?.state).toEqual({
        status: 'chargeback-lost',
        paidOn: '2027-03-15',
        lostOn: '2027-03-14',
      });
    });

    it.each([
      [
        ['--paid-on', '2027-03-16'],
        'confirm',
        "--paid-on can't be after today (2027-03-15).",
      ],
      [
        ['--paid-on', '11/03/2027'],
        'confirm',
        '--paid-on must be yyyy-MM-dd, not "11/03/2027".',
      ],
      [
        ['--paid-on', '2027-03-11'],
        'refund',
        '--paid-on goes with --event confirm only.',
      ],
      [
        ['--on', '2027-03-11'],
        'confirm',
        '--on goes with --event refund only.',
      ],
      [
        ['--on', '2027-03-16'],
        'refund',
        "--on can't be after today (2027-03-15).",
      ],
    ])('refuses %o with %s, writing no event', async (extra, event, message) => {
      await expect(
        run({ argv: [...simulate(event), ...extra], paymentProvider }),
      ).rejects.toThrow(message);
      expect(await fake.listEvents({ chargeId })).toEqual([]);
    });

    it('is refused unless BILLING_PROVIDER=fake, with --paid-on too', async () => {
      await expect(
        run({
          argv: [...simulate('confirm'), '--paid-on', '2027-03-11'],
          paymentProvider: { provider: 'asaas' },
        }),
      ).rejects.toThrow(
        'simulate-payment runs only with BILLING_PROVIDER=fake, not asaas.',
      );
      expect(await fake.listEvents({ chargeId })).toEqual([]);
    });
  });

  describe('simulate-invoice', () => {
    const CHURCH_ID = 'aaaaaaa2-0000-4000-8000-000000000002';
    const SLUG = 'invoiced-church';
    /** 12:00 in São Paulo on Friday 5 March 2027. */
    const NOW = parseInstant({ value: '2027-03-05T15:00:00.000Z' });
    const MARCH_5 = parseCalendarDay({ value: '2027-03-05' });
    let fakeInvoices: DbFakeInvoiceProvider;
    let paymentProvider: OperatorPaymentProvider;
    let billId: string;

    const simulate = (event: string, month = '2027-03', church = SLUG) => [
      'simulate-invoice',
      '--environment',
      'staging',
      '--church',
      church,
      '--month',
      month,
      '--event',
      event,
    ];

    /** One try for March's Bill, sent to the fake as the issuing job will send it. */
    const sendInvoice = async (createdAt: string) => {
      const { invoiceId } = await fakeInvoices.issue({
        reference: `church-nfse-${createdAt}`,
        customer: {
          reference: `church-nfse-payer-${billId}`,
          customerId: null,
          payer: PAYER_PROFILE,
        },
        amountCentavos: 9900,
        issueOn: MARCH_5,
        description: 'Descrição inventada',
        observations: 'Observação inventada',
        taxValues: MADE_UP_TAX_VALUES,
      });
      await testDb.insert(serviceInvoice).values({
        billId,
        provider: 'fake',
        state: 'refused',
        origin: 'job',
        createdAt: new Date(createdAt),
        sentAt: new Date(createdAt),
        providerInvoiceId: invoiceId,
      });
      return invoiceId;
    };

    const stateOf = async (invoiceId: string) =>
      (await fakeInvoices.read({ invoiceId }))?.state;

    beforeEach(async () => {
      setTestClock({ instant: NOW });
      await createChurch({
        db: testDb,
        id: CHURCH_ID,
        name: 'Invoiced Church',
        slug: SLUG,
      });
      billId = await insertBill({
        churchId: CHURCH_ID,
        month: parseCalendarDay({ value: '2027-03-01' }),
        status: 'paid',
        totalCentavos: 9900,
        paidOn: MARCH_5,
      });
      fakeInvoices = new DbFakeInvoiceProvider({ db: testDb });
      const fake = buildFakePaymentProvider({ database: testDb });
      paymentProvider = {
        provider: 'fake',
        fake,
        fakeInvoices,
        recorder: new PaymentHintRecorder({
          paymentProvider: fake,
          paymentHintRepository: new DrizzlePaymentHintRepository({
            db: testDb,
          }),
        }),
      };
    });

    it.each([
      [undefined, 'unset'],
      [{ provider: 'off' }, 'off'],
      [{ provider: 'asaas' }, 'asaas'],
    ] as const)('is refused unless BILLING_PROVIDER=fake (%o), changing nothing', async (other, named) => {
      const invoiceId = await sendInvoice('2027-03-05T14:00:00Z');
      await expect(
        run({ argv: simulate('authorise'), paymentProvider: other }),
      ).rejects.toThrow(
        `simulate-invoice runs only with BILLING_PROVIDER=fake, not ${named}.`,
      );
      expect(await stateOf(invoiceId)).toBe('issuing');
    });

    it.each([
      [['authorise'], 'authorised'],
      [['refuse'], 'refused'],
      [['authorise', 'cancel'], 'cancelled'],
      [['authorise', 'deny-cancel'], 'cancel-denied'],
    ])('%o leaves the invoice %s at the fake, and our row and Bill as they were', async (events, state) => {
      await setupIdentity();
      const invoiceId = await sendInvoice('2027-03-05T14:00:00Z');
      const ours = async () => [
        await testDb.select().from(serviceInvoice),
        await testDb.select().from(bill),
        await operatorActions(),
        await hintsStored(),
      ];
      const before = await ours();
      for (const event of events) {
        await run({ argv: simulate(event), paymentProvider });
      }
      expect(await stateOf(invoiceId)).toBe(state);
      expect(await ours()).toEqual(before);
    });

    it('carries out or denies a cancellation the app asked for', async () => {
      const invoiceId = await sendInvoice('2027-03-05T14:00:00Z');
      await run({ argv: simulate('authorise'), paymentProvider });
      await fakeInvoices.cancel({ invoiceId });
      await run({ argv: simulate('deny-cancel'), paymentProvider });
      expect(await stateOf(invoiceId)).toBe('cancel-denied');
    });

    it("answers for the Bill's newest try", async () => {
      const older = await sendInvoice('2027-03-05T13:00:00Z');
      const newer = await sendInvoice('2027-03-05T14:00:00Z');
      await run({ argv: simulate('authorise'), paymentProvider });
      expect(await stateOf(newer)).toBe('authorised');
      expect(await stateOf(older)).toBe('issuing');
    });

    it('refuses an event the invoice cannot take', async () => {
      const invoiceId = await sendInvoice('2027-03-05T14:00:00Z');
      await expect(
        run({ argv: simulate('cancel'), paymentProvider }),
      ).rejects.toThrow(`Invoice ${invoiceId} is issuing`);
      expect(await stateOf(invoiceId)).toBe('issuing');
    });

    it.each([
      [
        simulate('confirm'),
        'The event must be one of authorise, refuse, cancel, deny-cancel, not "confirm".',
      ],
      [
        simulate('authorise', '03/2027'),
        '--month must be yyyy-MM, not "03/2027".',
      ],
      [
        simulate('authorise', '2027-03', 'no-such-church'),
        'No Church "no-such-church".',
      ],
      [
        simulate('authorise'),
        `Church "${SLUG}" has no invoice sent for its Bill of 2027-03.`,
      ],
    ])('refuses %o', async (argv, message) => {
      await expect(run({ argv, paymentProvider })).rejects.toThrow(message);
    });
  });

  describe('register-payment-webhook', () => {
    const register = (baseUrl = 'https://church.example') => [
      'register-payment-webhook',
      '--environment',
      'staging',
      '--base-url',
      baseUrl,
      '--alert-email',
      'operator@church.example',
    ];
    let server: AsaasDocsServer;
    let asaas: OperatorAsaas;

    beforeEach(() => {
      server = new AsaasDocsServer();
      asaas = {
        client: new AsaasClient({ apiKey: DOCS_API_KEY, http: server.http }),
        webhookToken: DOCS_WEBHOOK_TOKEN,
      };
    });

    it('registers our URL and token at Asaas, sent NON_SEQUENTIALLY', async () => {
      // An operator exists, so a stray Operator Action could be written.
      await setupIdentity();
      const before = await operatorActions();
      await run({ argv: register(), asaas });

      expect(await operatorActions()).toEqual(before);
      expect(server.requests).toHaveLength(1);
      expect(server.requests[0]).toMatchObject({
        method: 'POST',
        path: '/webhooks',
        body: {
          url: 'https://church.example/webhooks/payments/asaas',
          authToken: DOCS_WEBHOOK_TOKEN,
          sendType: 'NON_SEQUENTIALLY',
          enabled: true,
          interrupted: false,
          email: 'operator@church.example',
        },
      });
      expect(server.requests[0]?.body?.events).toEqual(
        expect.arrayContaining(['PAYMENT_RECEIVED', 'PAYMENT_REFUNDED']),
      );
    });

    it.each([
      [false, 'leaves out', PAYMENT_WEBHOOK_EVENTS],
      [
        true,
        'adds',
        [...PAYMENT_WEBHOOK_EVENTS, ...PIX_AUTOMATIC_WEBHOOK_EVENTS],
      ],
    ])('with pixAutomaticEnabled %s, %s its events, which Asaas refuses on an account without it', async (pixAutomaticEnabled, _verb, events) => {
      await registerPaymentWebhook({
        ...asaas,
        baseUrl: 'https://church.example',
        alertEmail: 'operator@church.example',
        pixAutomaticEnabled,
      });
      expect(server.requests[0]?.body?.events).toEqual(events);
    });

    it('is refused unless BILLING_PROVIDER=asaas, calling nothing', async () => {
      await expect(run({ argv: register() })).rejects.toThrow(
        'register-payment-webhook runs only with BILLING_PROVIDER=asaas and its secrets.',
      );
      expect(server.requests).toEqual([]);
    });

    it.each([
      'http://church.example',
      'https://church.example/api',
    ])('refuses the base URL %s, calling nothing', async (baseUrl) => {
      await expect(run({ argv: register(baseUrl), asaas })).rejects.toThrow(
        "--base-url must be the server's https address with no path",
      );
      expect(server.requests).toEqual([]);
    });

    it('refuses a target other than the connected environment', async () => {
      await expect(
        run({ argv: register(), asaas, runtimeEnvironment: 'development' }),
      ).rejects.toThrow();
      expect(server.requests).toEqual([]);
    });
  });

  describe('retention-status', () => {
    const STATUS = ['retention-status', '--environment', 'staging'];

    afterEach(() => {
      resetClock();
      vi.restoreAllMocks();
    });

    beforeEach(async () => {
      await buildModuleChurches();
      await testDb
        .update(churchModule)
        .set({ isOn: false, changedAt: new Date('2027-03-01T03:00:00.000Z') })
        .where(eq(churchModule.churchId, CHURCH));
    });

    it('prints each Church with a paid Module off, by the one rule, writing nothing', async () => {
      const lines: string[] = [];
      vi.spyOn(console, 'log').mockImplementation((line: string) => {
        lines.push(line);
      });
      setTestClock({
        instant: parseInstant({ value: '2028-01-30T03:00:00.000Z' }),
      });
      await setupIdentity();
      const setUp = await actionsOf();
      const setUpOperator = await operatorActions();

      await run({ argv: STATUS });

      expect(lines).toContain(
        'Church modules-a (93333333-3333-4333-8333-333333333333), Module scheduling',
      );
      expect(lines).toContain('  first warning: not queued');
      expect(await testDb.select().from(outboxMessage)).toEqual([]);
      expect(await actionsOf()).toEqual(setUp);
      // Read only: no Operator Action either.
      expect(await operatorActions()).toEqual(setUpOperator);
    });

    it('refuses until setup-identity has run, printing nothing', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});

      await expect(run({ argv: STATUS })).rejects.toThrow(/setup-identity/);
      expect(log).not.toHaveBeenCalled();
    });

    it('refuses a wrong environment or a stray argument, printing nothing', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});

      await expect(
        run({ argv: STATUS, runtimeEnvironment: 'development' }),
      ).rejects.toThrow();
      await expect(
        run({ argv: ['retention-status', '--environment', 'local'] }),
      ).rejects.toThrow('Refusing target "local"');
      await expect(run({ argv: [...STATUS, 'now'] })).rejects.toThrow(
        'A value without its flag',
      );
      expect(log).not.toHaveBeenCalled();
    });
  });
});
