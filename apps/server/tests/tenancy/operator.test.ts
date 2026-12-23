import {
  invitation,
  operatorAction,
  organization,
  outboxMessage,
  priceTable,
  termsVersion,
  user,
} from '@church/db';
import { parseInstant, setTestClock } from '@lunalabs/time';
import { count, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { PLATFORM_OPERATOR_EMAIL } from '@/scripts/ensure-platform-operator';
import { runOperatorCommand } from '@/scripts/operator';
import { buildOperatorBilling } from '@/scripts/operator-billing';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import {
  buildModuleChurches,
  buildPerson,
  CHURCH,
  neverTurnedOn,
  OTHER_CHURCH,
} from '@/tests/test-support/church-modules';
import { operatorBilling } from '@/tests/test-support/operator-billing';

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
}

function run({
  argv,
  billing = operatorBilling,
  runtimeEnvironment = 'staging',
  connectedAs = `church_${runtimeEnvironment}`,
}: RunInput) {
  return runOperatorCommand({
    db: testDb,
    billing,
    argv,
    connected: {
      environment: runtimeEnvironment,
      database: connectedAs,
      role: connectedAs,
    },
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
});
