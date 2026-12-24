import { randomUUID } from 'node:crypto';
import {
  assignment,
  church,
  providerCleanUp,
  user,
  volunteer,
} from '@church/db';
import { env } from '@church/env/server';
import type { ObjectKeyInput } from '@lunalabs/file-storage';
import {
  parseCalendarDay,
  parseInstant,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import { and, asc, eq, sql } from 'drizzle-orm';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';
import { createCompositionRoot } from '@/main/di/composition-root';
import { emailTemplates } from '@/main/di/email-templates';
import { accountPhotoKey } from '@/modules/core/domain/account-photo';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { churchLogoKey } from '@/modules/core/domain/church-logo';
import { PLATFORM_OPERATOR_EMAIL } from '@/modules/core/domain/platform-operator';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import { BILLS_STAY_LINE } from '@/scripts/delete-account';
import { runOperatorCommand } from '@/scripts/operator';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import {
  buildMinistry,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import {
  buildAssignment,
  buildCycle,
  buildEvent,
  buildEventTimeBlock,
  buildMinistryParticipation,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import { buildVolunteer } from '@/seeds/builders/volunteer';
import { readCatalog } from '@/tests/integration/person-data-check';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { RecordingErrorReporter } from '@/tests/test-support/bill-issuer';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';
import { operatorBilling } from '@/tests/test-support/operator-billing';
import { buildPayments, buildTestFake } from '@/tests/test-support/payments';

/**
 * `operator delete-account` (spec #1545, section 11, W8): the Platform
 * Operator's Account deletion, with its preview, its refusals and a Church
 * whose only member is the person deleted whole. Only the test database.
 */

const NOW = parseInstant({ value: '2026-11-15T12:00:00Z' });
/** Igreja Alfa: Marta is its Owner and its only member. */
const CHURCH_A = '00000000-0000-4000-8000-00000000000a';
/** Igreja Beta: Otília owns it, João serves in it. */
const CHURCH_B = '00000000-0000-4000-8000-00000000000b';
const MARTA = 'marta-0000-sole-member';
const PEDRO = 'pedro-0000-beta-alfa-beta';
const OTILIA = 'otilia-000-owner-of-b';
const JOAO = 'joao-00000-moved-a-to-b';
const LOGO_A = churchLogoKey({
  churchId: ChurchId.from(CHURCH_A),
  sha256: 'a'.repeat(64),
});
const REPLACED_LOGO_A = churchLogoKey({
  churchId: ChurchId.from(CHURCH_A),
  sha256: 'b'.repeat(64),
});
const LOGO_B = churchLogoKey({
  churchId: ChurchId.from(CHURCH_B),
  sha256: 'c'.repeat(64),
});
const PNG = new Uint8Array([137, 80, 78, 71]);
/** The deletion's Instant in the log line. */
const DELETED_AT = '2026-11-15T12:00:00.000Z';

/** Storage that refuses every removal, as one down after the commit. */
class RefusingObjectStorage extends InMemoryObjectStorage {
  override async delete(_input: ObjectKeyInput): Promise<void> {
    throw new Error('storage down');
  }
}

/** Storage that refuses to remove the files named in `refused`, and removes the rest. */
class PartlyRefusingObjectStorage extends InMemoryObjectStorage {
  readonly refused = new Set<string>();

  override async delete(input: ObjectKeyInput): Promise<void> {
    if (this.refused.has(input.key)) throw new Error('storage down');
    await super.delete(input);
  }
}

let storage: InMemoryObjectStorage;
let emailSender: CaptureEmailSender;
let output: { log: string[]; info: string[]; warn: string[] };
let spies: MockInstance[];

/** The server's own Account deletion over the test database, as the command's main wires it. */
function serverDeletion(objectStorage: InMemoryObjectStorage) {
  return createCompositionRoot({
    objectStorage,
    emailSender,
    webShell: { publicOrigin: env.CORS_ORIGIN, readIndexHtml: async () => '' },
  }).operatorAccountDeletion;
}

interface ProfileInput {
  userId: string;
  churchId: string;
  /** The month of 2026 the profile was left in. */
  month: string;
}

interface RunInput {
  argv: string[];
  storage?: InMemoryObjectStorage;
}

/** `operator delete-account --environment staging …`, connected to staging. */
function run({ argv, storage: objectStorage = storage }: RunInput) {
  return runOperatorCommand({
    db,
    billing: operatorBilling,
    accountDeletion: serverDeletion(objectStorage),
    argv: ['delete-account', '--environment', 'staging', ...argv],
    connected: {
      environment: 'staging',
      database: 'church_staging',
      role: 'church_staging',
    },
  });
}

interface PastServiceInput {
  churchId: string;
  volunteerId: string;
  /** A second past service in the same Church needs its own Ministry and Cycle. */
  ministryName?: string;
  /** The Cycle's month, `YYYY-MM`; its service is on the 4th. */
  month?: string;
}

/** A Shift that already happened, with an Assignment of this Volunteer. */
async function pastService({
  churchId,
  volunteerId,
  ministryName = 'Louvor',
  month = '2026-10',
}: PastServiceInput) {
  const ministry = await buildMinistry({ db, churchId, name: ministryName });
  const inMinistry = { db, churchId, ministryId: ministry.id };
  const role = await buildRole({ ...inMinistry, name: 'Voz' });
  const sector = await buildSector({ ...inMinistry, name: 'Palco' });
  const cycle = await buildCycle({
    db,
    churchId,
    name: month,
    startDate: parseCalendarDay({ value: `${month}-01` }),
    endDate: parseCalendarDay({ value: `${month}-28` }),
    state: 'past-from-open',
  });
  const start = parseInstant({ value: `${month}-04T09:00:00Z` });
  const end = parseInstant({ value: `${month}-04T11:00:00Z` });
  const event = await buildEvent({
    db,
    churchId,
    cycleId: cycle.id,
    title: 'Culto',
    start,
    end,
    status: 'scheduled',
  });
  const participation = await buildMinistryParticipation({
    ...inMinistry,
    eventId: event.id,
    state: 'published',
    eventTimeBlockIds: [],
  });
  const block = await buildEventTimeBlock({
    db,
    churchId,
    eventId: event.id,
    start,
    end,
  });
  const inSchedule = { db, churchId, participationId: participation.id };
  const shift = await buildShift({
    ...inSchedule,
    eventTimeBlockId: block.id,
    start,
    end,
  });
  const requirement = await buildShiftRequirement({
    ...inSchedule,
    shiftId: shift.id,
    roleId: role.id,
    sectorId: sector.id,
    peopleNeeded: 1,
  });
  await buildAssignment({
    ...inSchedule,
    shiftId: shift.id,
    volunteerId,
    roleId: role.id,
    shiftRequirementId: requirement.id,
    status: 'pending',
  });
}

/**
 * Two Churches. Marta alone in Igreja Alfa, with a current and a replaced
 * logo. João served there and moved to Igreja Beta, Otília's: his retired
 * profile and past service stay at Alfa, his active ones are at Beta.
 */
async function seedTwoChurches() {
  await buildChurch({
    db,
    id: CHURCH_A,
    name: 'Igreja Alfa',
    slug: 'igreja-alfa',
    timezone: 'UTC',
  });
  await buildChurch({
    db,
    id: CHURCH_B,
    name: 'Igreja Beta',
    slug: 'igreja-beta',
    timezone: 'UTC',
  });
  await buildUser({
    db,
    id: MARTA,
    name: 'Marta Leme',
    email: 'marta@delete.test',
  });
  await buildUser({
    db,
    id: OTILIA,
    name: 'Otília Prado',
    email: 'otilia@delete.test',
  });
  await buildUser({
    db,
    id: JOAO,
    name: 'João Reis',
    email: 'joao@delete.test',
  });
  await buildChurchMembership({
    db,
    churchId: CHURCH_A,
    userId: MARTA,
    accessLevel: 'admin',
  });
  await buildChurchMembership({
    db,
    churchId: CHURCH_B,
    userId: OTILIA,
    accessLevel: 'admin',
  });
  await buildChurchMembership({
    db,
    churchId: CHURCH_B,
    userId: JOAO,
    accessLevel: 'member',
  });
  const retired = await buildVolunteer({
    db,
    churchId: CHURCH_A,
    userId: JOAO,
    leftAt: parseInstant({ value: '2026-10-20T12:00:00Z' }),
  });
  await pastService({ churchId: CHURCH_A, volunteerId: retired.id });
  const active = await buildVolunteer({ db, churchId: CHURCH_B, userId: JOAO });
  await pastService({ churchId: CHURCH_B, volunteerId: active.id });
  await db
    .update(church)
    .set({ logoKey: LOGO_A })
    .where(eq(church.id, CHURCH_A));
  await db
    .update(church)
    .set({ logoKey: LOGO_B })
    .where(eq(church.id, CHURCH_B));
  for (const key of [LOGO_A, REPLACED_LOGO_A, LOGO_B]) {
    await storage.put({
      key,
      body: PNG,
      contentType: 'image/png',
      cacheControl: 'public',
    });
  }
}

function quoted(name: string) {
  return sql.identifier(name);
}

/** Each table's rows, hashed: equal snapshots mean nothing changed. */
async function snapshotDatabase(): Promise<Record<string, string>> {
  const { tables } = await readCatalog({ db });
  const snapshot: Record<string, string> = {};
  for (const table of tables) {
    const { rows } = await db.execute<{ hash: string | null }>(sql`
      select md5(string_agg(whole_row::text, '|' order by whole_row::text)) as hash
      from ${quoted(table)} as whole_row`);
    snapshot[table] = rows[0]?.hash ?? '';
  }
  return snapshot;
}

/** Every row, as text, of every table that names none of these values. */
async function rowsNamingNone(
  values: string[],
): Promise<Record<string, string[]>> {
  const { tables } = await readCatalog({ db });
  const patterns = sql`array[${sql.join(
    values.map((value) => sql`${`%${value}%`}`),
    sql`, `,
  )}]::text[]`;
  const rows: Record<string, string[]> = {};
  for (const table of tables) {
    const result = await db.execute<{ row: string }>(sql`
      select whole_row::text as row from ${quoted(table)} as whole_row
      where not (whole_row::text like any(${patterns}))
      order by 1`);
    rows[table] = result.rows.map(({ row }) => row);
  }
  return rows;
}

/** Every column of every table that still holds this value, as `table.column`. */
async function columnsHolding(value: string): Promise<string[]> {
  const { columns } = await readCatalog({ db });
  const found: string[] = [];
  for (const { table, column } of columns) {
    const { rows } = await db.execute<{ one: number }>(sql`
      select 1 as one from ${quoted(table)}
      where ${quoted(column)}::text like ${`%${value}%`} limit 1`);
    if (rows.length > 0) found.push(`${table}.${column}`);
  }
  return found;
}

/**
 * Alfa, deleted whole with the fake provider configured: only its clean-up
 * row holds its id, until `billing.clean-provider` has run.
 */
async function expectAlfaGoneOnceProviderCleaned(): Promise<void> {
  expect(await columnsHolding(CHURCH_A)).toEqual([
    'provider_clean_up.reference',
  ]);
  expect(
    await db
      .select({
        provider: providerCleanUp.provider,
        kind: providerCleanUp.kind,
        reference: providerCleanUp.reference,
      })
      .from(providerCleanUp)
      .orderBy(asc(providerCleanUp.id)),
  ).toEqual([
    { provider: 'fake', kind: 'delete-church-customers', reference: CHURCH_A },
  ]);
  await buildPayments({
    provider: buildTestFake(),
    errorReporter: new RecordingErrorReporter(),
  })
    .jobs.find(({ name }) => name === 'billing.clean-provider')
    ?.run();
  expect(await columnsHolding(CHURCH_A)).toEqual([]);
  expect(await db.select().from(providerCleanUp)).toEqual([]);
}

/** The log lines `[AccountDeletion] deleted` wrote, parsed. */
function deletionLogLines(): unknown[] {
  return output.info
    .filter((line) => line.startsWith('[AccountDeletion] deleted '))
    .map((line) => JSON.parse(line.slice('[AccountDeletion] deleted '.length)));
}

const CONFIRM_MARTA = ['--confirm', MARTA, '--delete-churches', CHURCH_A];

beforeEach(async () => {
  setTestClock({ instant: NOW });
  await truncateAll();
  storage = new InMemoryObjectStorage();
  emailSender = new CaptureEmailSender({
    appName: 'Church',
    templates: emailTemplates,
  });
  output = { log: [], info: [], warn: [] };
  spies = (['log', 'info', 'warn'] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      output[level].push(args.map(String).join(' '));
    }),
  );
  await seedTwoChurches();
});

afterEach(() => {
  for (const spy of spies) spy.mockRestore();
  resetClock();
});

describe('operator delete-account', () => {
  it('previews the deletion, naming the Church deleted whole, and changes nothing', async () => {
    const before = await snapshotDatabase();

    await run({ argv: ['--email', 'marta@delete.test'] });

    const printed = output.log.join('\n');
    expect(printed).toContain(
      `Account ${MARTA}: Marta Leme <marta@delete.test>`,
    );
    expect(printed).toContain(`  - Igreja Alfa (${CHURCH_A})`);
    expect(printed).toContain(BILLS_STAY_LINE);
    expect(printed).toContain(
      `Nothing changed. To delete, run again with: --confirm ${MARTA} --delete-churches ${CHURCH_A}`,
    );
    expect(await snapshotDatabase()).toEqual(before);
    expect([...storage.objects.keys()].sort()).toEqual(
      [LOGO_A, REPLACED_LOGO_A, LOGO_B].sort(),
    );
  });

  it.each([
    ['an environment other than the one connected', 'production', 'staging'],
    [
      'a staging label whose connection reaches church_production',
      'staging',
      'production',
    ],
  ])('refuses %s before reading anything', async (_label, requested, connected) => {
    const before = await snapshotDatabase();

    await expect(
      runOperatorCommand({
        db,
        billing: operatorBilling,
        accountDeletion: serverDeletion(storage),
        argv: [
          'delete-account',
          '--environment',
          requested,
          '--user-id',
          MARTA,
          ...CONFIRM_MARTA,
        ],
        connected: {
          environment: 'staging',
          database: `church_${connected}`,
          role: `church_${connected}`,
        },
      }),
    ).rejects.toThrow(/Refusing target|connected to database/);
    expect(output.log).toEqual([]);
    expect(await snapshotDatabase()).toEqual(before);
  });

  it('refuses a --confirm that is not the User ID, and changes nothing', async () => {
    const before = await snapshotDatabase();

    await expect(
      run({
        argv: [
          '--user-id',
          MARTA,
          '--confirm',
          OTILIA,
          '--delete-churches',
          CHURCH_A,
        ],
      }),
    ).rejects.toThrow(`--confirm must be the User ID ${MARTA}`);
    expect(await snapshotDatabase()).toEqual(before);
  });

  it('refuses to delete a sole member’s Church it was not told to, and changes nothing', async () => {
    const before = await snapshotDatabase();

    await expect(
      run({ argv: ['--user-id', MARTA, '--confirm', MARTA] }),
    ).rejects.toThrow(`core: sole-member-owner in Igreja Alfa (${CHURCH_A})`);
    expect(await snapshotDatabase()).toEqual(before);
    expect(storage.objects.size).toBe(3);
  });

  it('refuses an Owner whose Church has other members, as the API does', async () => {
    const before = await snapshotDatabase();

    // A thrown refusal is the command's exit 1.
    await expect(run({ argv: ['--user-id', OTILIA] })).rejects.toThrow(
      'Nothing changed. Solve each refusal above first, then preview again: ' +
        'docs/operations/account-deletion.md',
    );
    expect(output.log.join('\n')).not.toContain('--confirm');
    await expect(
      run({
        argv: [
          '--user-id',
          OTILIA,
          '--confirm',
          OTILIA,
          '--delete-churches',
          CHURCH_B,
        ],
      }),
    ).rejects.toThrow(
      [
        'Refused, nothing changed:',
        `  - core: church-owner in Igreja Beta (${CHURCH_B})`,
        `  - core: not-sole-member in Igreja Beta (${CHURCH_B})`,
      ].join('\n'),
    );

    expect(output.log.join('\n')).toContain(
      `Refused, nothing can be deleted now:\n  - core: church-owner in Igreja Beta (${CHURCH_B})`,
    );
    expect(await snapshotDatabase()).toEqual(before);
  });

  it("refuses the Platform Operator's User", async () => {
    const operator = randomUUID();
    await buildUser({
      db,
      id: operator,
      name: 'Platform Operator',
      email: PLATFORM_OPERATOR_EMAIL,
    });
    const before = await snapshotDatabase();

    await expect(
      run({ argv: ['--user-id', operator, '--confirm', operator] }),
    ).rejects.toThrow('core: platform-operator');
    expect(await snapshotDatabase()).toEqual(before);
  });

  it('deletes a sole member’s Church whole, with its logo files, and nothing else', async () => {
    const othersBefore = await rowsNamingNone([CHURCH_A, MARTA]);

    await run({ argv: ['--email', 'MARTA@delete.test', ...CONFIRM_MARTA] });

    await expectAlfaGoneOnceProviderCleaned();
    expect(await columnsHolding(MARTA)).toEqual([]);
    // João's retired profile and past service at Alfa went with it; Beta's stay.
    expect(
      await db
        .select({ churchId: volunteer.churchId })
        .from(volunteer)
        .where(eq(volunteer.userId, JOAO))
        .orderBy(asc(volunteer.id)),
    ).toEqual([{ churchId: CHURCH_B }]);
    expect(await rowsNamingNone([CHURCH_A, MARTA])).toEqual(othersBefore);
    expect([...storage.objects.keys()]).toEqual([LOGO_B]);
    expect(deletionLogLines()).toEqual([
      {
        userId: MARTA,
        deletedAt: DELETED_AT,
        by: 'operator',
        deletedChurchIds: [CHURCH_A],
      },
    ]);
    expect(emailSender.sent).toEqual([
      expect.objectContaining({
        kind: 'auth.account-deleted',
        to: 'marta@delete.test',
      }),
    ]);
    expect(output.log.join('\n')).toContain(
      `Account ${MARTA} deleted. Churches deleted whole: ${CHURCH_A}.`,
    );
  });

  it('deletes a sole member’s Church that Volunteer Transfers point into, keeping the profiles they came from', async () => {
    // Marta moved from Beta into Alfa; Pedro went Beta → Alfa → Beta. Both
    // chains point from a Beta profile at an Alfa one, which the Church takes.
    const martaAtAlfa = await buildVolunteer({
      db,
      churchId: CHURCH_A,
      userId: MARTA,
    });
    const martaAtBeta = await buildVolunteer({
      db,
      churchId: CHURCH_B,
      userId: MARTA,
      leftAt: parseInstant({ value: '2026-09-01T12:00:00Z' }),
    });
    await pastService({
      churchId: CHURCH_B,
      volunteerId: martaAtBeta.id,
      ministryName: 'Recepção',
      month: '2026-08',
    });
    await buildUser({
      db,
      id: PEDRO,
      name: 'Pedro Lima',
      email: 'pedro@delete.test',
    });
    await buildChurchMembership({
      db,
      churchId: CHURCH_B,
      userId: PEDRO,
      accessLevel: 'member',
    });
    const pedroFirst = await buildVolunteer({
      db,
      churchId: CHURCH_B,
      userId: PEDRO,
      leftAt: parseInstant({ value: '2026-08-01T12:00:00Z' }),
    });
    await pastService({
      churchId: CHURCH_B,
      volunteerId: pedroFirst.id,
      ministryName: 'Mídia',
      month: '2026-07',
    });
    const pedroAtAlfa = await buildVolunteer({
      db,
      churchId: CHURCH_A,
      userId: PEDRO,
      leftAt: parseInstant({ value: '2026-09-15T12:00:00Z' }),
    });
    const pedroBack = await buildVolunteer({
      db,
      churchId: CHURCH_B,
      userId: PEDRO,
    });
    const chain: [string, string][] = [
      [martaAtBeta.id, martaAtAlfa.id],
      [pedroFirst.id, pedroAtAlfa.id],
      [pedroAtAlfa.id, pedroBack.id],
    ];
    for (const [from, to] of chain) {
      await db
        .update(volunteer)
        .set({ successorVolunteerId: to })
        .where(eq(volunteer.id, from));
    }

    await run({ argv: ['--user-id', MARTA, ...CONFIRM_MARTA] });

    await expectAlfaGoneOnceProviderCleaned();
    expect(await columnsHolding(MARTA)).toEqual([]);
    expect(
      await db
        .select({
          id: volunteer.id,
          churchId: volunteer.churchId,
          successorVolunteerId: volunteer.successorVolunteerId,
        })
        .from(volunteer)
        .where(eq(volunteer.userId, PEDRO))
        .orderBy(asc(volunteer.leftAt)),
    ).toEqual([
      {
        id: pedroFirst.id,
        churchId: CHURCH_B,
        successorVolunteerId: pedroBack.id,
      },
      { id: pedroBack.id, churchId: CHURCH_B, successorVolunteerId: null },
    ]);
    // Past service at Beta stays: João's and Pedro's with them, Marta's without her.
    const [joaoAtBeta] = await db
      .select({ id: volunteer.id })
      .from(volunteer)
      .where(and(eq(volunteer.userId, JOAO), eq(volunteer.churchId, CHURCH_B)));
    const kept = [joaoAtBeta?.id, pedroFirst.id].sort();
    expect(
      await db
        .select({ volunteerId: assignment.volunteerId })
        .from(assignment)
        .where(eq(assignment.churchId, CHURCH_B))
        .orderBy(asc(assignment.volunteerId)),
    ).toEqual([
      { volunteerId: kept[0] },
      { volunteerId: kept[1] },
      { volunteerId: null },
    ]);
  });

  it('follows a chain through several profiles of the deleted Church, to the next one outside it', async () => {
    const profileOf = async ({ userId, churchId, month }: ProfileInput) => {
      const { id } = await buildVolunteer({
        db,
        churchId,
        userId,
        leftAt: parseInstant({ value: `2026-${month}-01T12:00:00Z` }),
      });
      return id;
    };
    const [joaoFirst, joaoAtAlfa, joaoAtAlfaAgain, joaoBack] = [
      await profileOf({ userId: JOAO, churchId: CHURCH_B, month: '01' }),
      await profileOf({ userId: JOAO, churchId: CHURCH_A, month: '02' }),
      await profileOf({ userId: JOAO, churchId: CHURCH_A, month: '03' }),
      await profileOf({ userId: JOAO, churchId: CHURCH_B, month: '04' }),
    ];
    // Otília went to Alfa and left it without another profile.
    const otiliaFirst = await profileOf({
      userId: OTILIA,
      churchId: CHURCH_B,
      month: '01',
    });
    const otiliaAtAlfa = await profileOf({
      userId: OTILIA,
      churchId: CHURCH_A,
      month: '02',
    });
    const chain: [string, string][] = [
      [joaoFirst, joaoAtAlfa],
      [joaoAtAlfa, joaoAtAlfaAgain],
      [joaoAtAlfaAgain, joaoBack],
      [otiliaFirst, otiliaAtAlfa],
    ];
    for (const [from, to] of chain) {
      await db
        .update(volunteer)
        .set({ successorVolunteerId: to })
        .where(eq(volunteer.id, from));
    }

    await run({ argv: ['--user-id', MARTA, ...CONFIRM_MARTA] });

    await expectAlfaGoneOnceProviderCleaned();
    const successorOf = async (id: string) => {
      const [row] = await db
        .select({ successorVolunteerId: volunteer.successorVolunteerId })
        .from(volunteer)
        .where(eq(volunteer.id, id));
      return row?.successorVolunteerId;
    };
    expect(await successorOf(joaoFirst)).toBe(joaoBack);
    expect(await successorOf(otiliaFirst)).toBeNull();
  });

  it('reports logo files a failed removal left, and the deletion stands', async () => {
    const refusing = new RefusingObjectStorage();
    for (const [key, object] of storage.objects)
      refusing.objects.set(key, object);

    await run({
      argv: ['--user-id', MARTA, ...CONFIRM_MARTA],
      storage: refusing,
    });

    await expectAlfaGoneOnceProviderCleaned();
    expect(await columnsHolding(MARTA)).toEqual([]);
    expect([...refusing.objects.keys()].sort()).toEqual(
      [LOGO_A, REPLACED_LOGO_A, LOGO_B].sort(),
    );
    expect(output.warn).toEqual([
      `[AccountDeletion] logo files left in storage ${JSON.stringify({
        userId: MARTA,
        churchId: CHURCH_A,
        errorName: 'Error',
      })}`,
      `Logo files of Church ${CHURCH_A} could not all be removed; the deletion stands. ` +
        'Remove them by hand: docs/operations/account-deletion.md',
    ]);
    expect(deletionLogLines()).toEqual([
      {
        userId: MARTA,
        deletedAt: DELETED_AT,
        by: 'operator',
        deletedChurchIds: [CHURCH_A],
      },
    ]);
  });

  it('goes on past a logo file it could not remove, and reports it', async () => {
    const partly = new PartlyRefusingObjectStorage();
    for (const [key, object] of storage.objects)
      partly.objects.set(key, object);
    // Listed first: before the fix, the refusal left the next file too.
    partly.refused.add(LOGO_A);

    await run({
      argv: ['--user-id', MARTA, ...CONFIRM_MARTA],
      storage: partly,
    });

    expect([...partly.objects.keys()].sort()).toEqual([LOGO_A, LOGO_B].sort());
    expect(output.warn).toEqual([
      `[AccountDeletion] logo files left in storage ${JSON.stringify({
        userId: MARTA,
        churchId: CHURCH_A,
        errorName: 'Error',
      })}`,
      `Logo files of Church ${CHURCH_A} could not all be removed; the deletion stands. ` +
        'Remove them by hand: docs/operations/account-deletion.md',
    ]);
  });

  it('deletes a plain member by User ID, no Church with them', async () => {
    await run({ argv: ['--user-id', JOAO, '--confirm', JOAO] });

    expect(await columnsHolding(JOAO)).toEqual([]);
    expect(
      await db.select({ id: church.id }).from(church).orderBy(asc(church.id)),
    ).toEqual([{ id: CHURCH_A }, { id: CHURCH_B }]);
    expect(deletionLogLines()).toEqual([
      {
        userId: JOAO,
        deletedAt: DELETED_AT,
        by: 'operator',
        deletedChurchIds: [],
      },
    ]);
    expect([...storage.objects.keys()].sort()).toEqual(
      [LOGO_A, REPLACED_LOGO_A, LOGO_B].sort(),
    );
  });
});

describe('operator delete-account and Account photos', () => {
  /** João's photo and a file a failed removal left; a User whose ID starts like his has one too. */
  const JOAO_PHOTO = accountPhotoKey({
    userId: UserId.from(JOAO),
    photoId: '0f6a4d2c-8b1e-4c3a-9e5f-7a2b1c0d9e81',
  });
  const JOAO_STRAY = accountPhotoKey({
    userId: UserId.from(JOAO),
    photoId: '5c2e9a1b-3d4f-4a6e-8b7c-1e0f2d3a4b59',
  });
  const NEIGHBOUR = `${JOAO}-2`;
  const NEIGHBOUR_PHOTO = accountPhotoKey({
    userId: UserId.from(NEIGHBOUR),
    photoId: '9e8d7c6b-5a4f-4e3d-a2c1-b0a9f8e7d6c5',
  });

  // Not columnsHolding: the neighbour's ID and photo key contain João's ID.
  function usersNamed(id: string) {
    return db.select({ id: user.id }).from(user).where(eq(user.id, id));
  }

  async function seedPhotos(target: InMemoryObjectStorage) {
    await db.update(user).set({ image: JOAO_PHOTO }).where(eq(user.id, JOAO));
    await buildUser({
      db,
      id: NEIGHBOUR,
      name: 'Joana Reis',
      email: 'joana@delete.test',
    });
    await db
      .update(user)
      .set({ image: NEIGHBOUR_PHOTO })
      .where(eq(user.id, NEIGHBOUR));
    for (const key of [JOAO_PHOTO, JOAO_STRAY, NEIGHBOUR_PHOTO]) {
      await target.put({
        key,
        body: PNG,
        contentType: 'image/webp',
        cacheControl: 'private, max-age=86400',
      });
    }
  }

  it("deletes every file under the person's prefix; another User's photo stays", async () => {
    await seedPhotos(storage);

    await run({ argv: ['--user-id', JOAO, '--confirm', JOAO] });

    expect(await usersNamed(JOAO)).toEqual([]);
    expect([...storage.objects.keys()].sort()).toEqual(
      [LOGO_A, REPLACED_LOGO_A, LOGO_B, NEIGHBOUR_PHOTO].sort(),
    );
    expect(output.warn).toEqual([]);
  });

  it('reports photo files a failed removal left, and the deletion stands', async () => {
    const refusing = new RefusingObjectStorage();
    await seedPhotos(refusing);

    await run({
      argv: ['--user-id', JOAO, '--confirm', JOAO],
      storage: refusing,
    });

    expect(await usersNamed(JOAO)).toEqual([]);
    expect(refusing.objects.has(JOAO_PHOTO)).toBe(true);
    expect(output.warn).toEqual([
      `[AccountDeletion] photo files left in storage ${JSON.stringify({
        userId: JOAO,
        errorName: 'Error',
      })}`,
      `Account photo files of ${JOAO} could not all be removed; the deletion stands. ` +
        'Remove them by hand: docs/operations/account-deletion.md',
    ]);
  });

  it('goes on past a photo file it could not remove, and reports it', async () => {
    const partly = new PartlyRefusingObjectStorage();
    await seedPhotos(partly);
    // Listed first: before the fix, the refusal left the stray file too.
    partly.refused.add(JOAO_PHOTO);

    await run({
      argv: ['--user-id', JOAO, '--confirm', JOAO],
      storage: partly,
    });

    expect(await usersNamed(JOAO)).toEqual([]);
    expect([...partly.objects.keys()].sort()).toEqual(
      [JOAO_PHOTO, NEIGHBOUR_PHOTO].sort(),
    );
    expect(output.warn).toEqual([
      `[AccountDeletion] photo files left in storage ${JSON.stringify({
        userId: JOAO,
        errorName: 'Error',
      })}`,
      `Account photo files of ${JOAO} could not all be removed; the deletion stands. ` +
        'Remove them by hand: docs/operations/account-deletion.md',
    ]);
  });
});
