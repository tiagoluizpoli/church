import { randomUUID } from 'node:crypto';
import {
  event,
  ministryParticipation,
  role,
  sector,
  shift,
  shiftRequirement,
  usualSetup,
} from '@church/db';
import { parseCalendarDay, resetClock, setTestClock } from '@lunalabs/time';
import { asc, eq } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { DbMinistryRoleManager } from '@/modules/core/application/db-ministry-role-manager';
import { DbSectorManager } from '@/modules/core/application/db-sector-manager';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { DrizzleSectorRepository } from '@/modules/core/infrastructure/repositories/drizzle-sector.repository';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import { DrizzleSchedulingArchiveBlockers } from '@/modules/scheduling/infrastructure/repositories/drizzle-scheduling-archive-blockers';
import {
  buildMinistry,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import { buildUsualSetup } from '@/seeds/builders/planning';
import { buildCycle } from '@/seeds/builders/scheduling';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { raceOnChurchLock } from '@/tests/test-support/church-lock-holder';
import {
  buildModuleChurches,
  CHURCH,
  moduleCalls,
  NOW,
  OTHER_CHURCH,
} from '@/tests/test-support/church-modules';
import {
  buildSchedulingChurch,
  type SchedulingChurch,
} from '@/tests/test-support/scheduling-church';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

/**
 * Spec #1550 section 14: while Volunteer Scheduling is off, a Role or Sector
 * used only in a Configuração padrão is archived after a warning, and those
 * headcount lines go with it. The one place an off Module's data changes.
 */

let server: UserHeaderApp;
const { turn } = moduleCalls(() => server);

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

afterEach(() => {
  resetClock();
});

interface Louvor extends SchedulingChurch {
  sectorId: string;
  /** Kept in every Configuração padrão: neither archive touches its lines. */
  keptRoleId: string;
  keptSectorId: string;
  morningBlockId: string;
  nightBlockId: string;
}

/**
 * Louvor's morning block has Voz in Palco twice and Violão in Plateia once;
 * its night block has only Voz in Palco. Recepção, another Ministry, has its
 * own lines on the same block.
 */
async function buildLouvor(
  input: Omit<Parameters<typeof buildSchedulingChurch>[0], 'server'> = {},
): Promise<Louvor> {
  const church = await buildSchedulingChurch({
    server: () => server,
    ...input,
  });
  const { churchId, ministryId, roleId } = church;
  const [sectorId] = [...church.labels].find(
    ([, label]) => label === 'sector',
  ) ?? [''];
  const inMinistry = { db, churchId, ministryId };
  const kept = {
    roleId: (await buildRole({ ...inMinistry, name: 'Violão' })).id,
    sectorId: (await buildSector({ ...inMinistry, name: 'Plateia' })).id,
  };
  const rows = await db
    .select()
    .from(usualSetup)
    .where(eq(usualSetup.ministryId, ministryId));
  const morning = rows.find(({ headcounts }) => headcounts.length > 0);
  const night = rows.find(({ headcounts }) => headcounts.length === 0);
  if (!morning || !night) throw new Error('Louvor has two blocks.');
  const line = (shiftIndex: number) => ({
    shiftIndex,
    sectorId,
    roleId,
    peopleNeeded: 1,
  });
  await db
    .update(usualSetup)
    .set({
      headcounts: [
        ...morning.headcounts,
        { shiftIndex: 0, ...kept, peopleNeeded: 3 },
      ],
    })
    .where(eq(usualSetup.id, morning.id));
  await db
    .update(usualSetup)
    .set({ headcounts: [line(0)] })
    .where(eq(usualSetup.id, night.id));

  const reception = await buildMinistry({ db, churchId, name: 'Recepção' });
  const inReception = { db, churchId, ministryId: reception.id };
  const porta = await buildRole({ ...inReception, name: 'Porta' });
  const entrada = await buildSector({ ...inReception, name: 'Entrada' });
  await buildUsualSetup({
    ...inReception,
    id: randomUUID(),
    serves: true,
    sourceTemplateTimeBlockId: morning.sourceTemplateTimeBlockId,
    shiftSplit: { kind: 'equal', count: 1 },
    headcounts: [
      {
        shiftIndex: 0,
        sectorId: entrada.id,
        roleId: porta.id,
        peopleNeeded: 2,
      },
    ],
  });
  return {
    ...church,
    sectorId,
    keptRoleId: kept.roleId,
    keptSectorId: kept.sectorId,
    morningBlockId: morning.sourceTemplateTimeBlockId,
    nightBlockId: night.sourceTemplateTimeBlockId,
  };
}

let louvor: Louvor;
let other: Louvor;

beforeEach(async () => {
  setTestClock({ instant: NOW });
  await truncateAll();
  await buildModuleChurches();
  louvor = await buildLouvor();
  other = await buildLouvor({
    churchId: OTHER_CHURCH,
    as: 'bea',
    prefix: 'other-',
  });
});

const switchTo = async (isOn: boolean) => {
  expect((await turn({ isOn })).statusCode).toBe(200);
};

/** Every Configuração padrão row of every Church, as stored. */
const everyUsualSetup = () =>
  db
    .select()
    .from(usualSetup)
    .orderBy(asc(usualSetup.churchId), asc(usualSetup.id));

const archivedAt = async (item: 'role' | 'sector', id: string) => {
  const table = item === 'role' ? role : sector;
  const [row] = await db
    .select({ archivedAt: table.archivedAt })
    .from(table)
    .where(eq(table.id, id));
  return row?.archivedAt;
};

interface ArchiveInput {
  item: 'role' | 'sector';
  id: string;
  church?: Louvor;
  payload?: object;
}

const archive = ({ item, id, church = louvor, payload }: ArchiveInput) =>
  server.call({
    as: church.as,
    church: church.churchId,
    method: 'POST',
    path:
      item === 'role'
        ? `/ministries/${church.ministryId}/roles/${id}/archive`
        : `/ministries/${church.ministryId}/sectors/${id}/archive`,
    payload,
  });

const CONFIRMED = { confirmRemoval: true };

type Reply = Awaited<ReturnType<typeof archive>>;

/** The headcount lines of one Louvor block, as stored. */
const linesOf = (
  rows: Awaited<ReturnType<typeof everyUsualSetup>>,
  block: string,
) =>
  rows.find(
    ({ ministryId, sourceTemplateTimeBlockId }) =>
      ministryId === louvor.ministryId && sourceTemplateTimeBlockId === block,
  )?.headcounts;

const items = [
  {
    item: 'role',
    code: 'ROLE_IN_USE',
    idOf: (church: Louvor) => church.roleId,
  },
  {
    item: 'sector',
    code: 'SECTOR_IN_USE',
    idOf: (church: Louvor) => church.sectorId,
  },
] as const;

describe.each(items)('archiving a $item while Volunteer Scheduling is off', ({
  item,
  code,
  idOf,
}) => {
  it('refuses without the confirmation, listing the Ministries that lose it, and changes nothing', async () => {
    await switchTo(false);
    const before = await everyUsualSetup();

    const response = await archive({ item, id: idOf(louvor) });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      error: code,
      blockers: [],
      removable: [{ ministryId: louvor.ministryId, ministryName: 'Louvor' }],
    });
    expect(await everyUsualSetup()).toEqual(before);
    expect(await archivedAt(item, idOf(louvor))).toBeNull();
  });

  it('archives with the confirmation and removes exactly its headcount lines', async () => {
    await switchTo(false);
    const before = await everyUsualSetup();

    const response = await archive({
      item,
      id: idOf(louvor),
      payload: CONFIRMED,
    });

    expect(response.statusCode).toBe(204);
    expect(await archivedAt(item, idOf(louvor))).not.toBeNull();
    const after = await everyUsualSetup();
    expect(linesOf(after, louvor.morningBlockId)).toEqual([
      {
        shiftIndex: 0,
        roleId: louvor.keptRoleId,
        sectorId: louvor.keptSectorId,
        peopleNeeded: 3,
      },
    ]);
    // A block left with no headcount stays.
    expect(linesOf(after, louvor.nightBlockId)).toEqual([]);
    const untouched = (rows: typeof before) =>
      rows
        .filter(
          ({ churchId, ministryId }) =>
            churchId !== CHURCH || ministryId !== louvor.ministryId,
        )
        .map(({ updatedAt: _updatedAt, ...row }) => row);
    // Other Ministries and other Churches keep every line.
    expect(untouched(after)).toEqual(untouched(before));
    expect(untouched(after)).toHaveLength(4);
    // Each Louvor row keeps everything but its lines.
    const rest = (rows: typeof before) =>
      rows
        .filter(({ ministryId }) => ministryId === louvor.ministryId)
        .map(({ headcounts: _h, updatedAt: _u, ...row }) => row);
    expect(rest(after)).toEqual(rest(before));
    expect(await archivedAt(item, idOf(other))).toBeNull();
  });

  it('refuses with the future Shifts when one uses it too, and removes nothing, even confirmed', async () => {
    await louvor.staffedEvent({
      title: 'Culto',
      day: 8,
      bounds: ['09:00', '10:00'],
      blocks: [{ label: 'Primeiro', bounds: ['09:00', '10:00'] }],
    });
    await switchTo(false);
    const before = await everyUsualSetup();

    for (const payload of [undefined, CONFIRMED]) {
      const response = await archive({ item, id: idOf(louvor), payload });

      expect(response.statusCode).toBe(409);
      const body = response.json();
      expect(body.error).toBe(code);
      expect(body.blockers).toEqual([
        expect.objectContaining({
          kind: 'requirement',
          ministryId: louvor.ministryId,
          cycleId: louvor.cycleId,
        }),
      ]);
      expect(body.removable).toBeUndefined();
    }
    expect(await everyUsualSetup()).toEqual(before);
    expect(await archivedAt(item, idOf(louvor))).toBeNull();
  });

  it('is gone from the Configuração padrão and from a new Cycle once Scheduling is on again', async () => {
    await switchTo(false);
    expect(
      (await archive({ item, id: idOf(louvor), payload: CONFIRMED }))
        .statusCode,
    ).toBe(204);
    await switchTo(true);

    const { blocks } = await louvor.ask({
      method: 'GET',
      path: `/ministries/${louvor.ministryId}/usual-setup`,
    });
    const shown = blocks.flatMap(
      ({ entry }: { entry?: { headcounts: object[] } }) =>
        entry?.headcounts ?? [],
    );
    expect(shown).toEqual([
      {
        shiftIndex: 0,
        roleId: louvor.keptRoleId,
        sectorId: louvor.keptSectorId,
        peopleNeeded: 3,
      },
    ]);

    const draft = await buildCycle({
      db,
      churchId: CHURCH,
      name: 'Dezembro',
      startDate: parseCalendarDay({ value: '2026-12-01' }),
      endDate: parseCalendarDay({ value: '2026-12-13' }),
      state: 'draft',
    });
    await louvor.ask({
      method: 'POST',
      path: `/admin/cycles/${draft.id}/apply-templates`,
      payload: { templateIds: [louvor.templateId] },
    });
    await louvor.ask({
      method: 'POST',
      path: `/admin/cycles/${draft.id}/open`,
    });
    const prefilled = await db
      .selectDistinct({
        roleId: shiftRequirement.roleId,
        sectorId: shiftRequirement.sectorId,
      })
      .from(shiftRequirement)
      .innerJoin(shift, eq(shift.id, shiftRequirement.shiftId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shiftRequirement.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(eq(event.cycleId, draft.id));
    const louvorLines = prefilled.filter(
      ({ roleId }) => roleId === louvor.keptRoleId || roleId === louvor.roleId,
    );
    expect(louvorLines).toEqual([
      { roleId: louvor.keptRoleId, sectorId: louvor.keptSectorId },
    ]);
  });
});

describe.each(
  items,
)('archiving a $item of a Ministry that stopped serving (#2072)', ({
  item,
  code,
  idOf,
}) => {
  const stopServing = async () => {
    const answer = await louvor.ask({
      method: 'PATCH',
      path: `/ministries/${louvor.ministryId}/scheduling`,
      payload: { serving: false },
    });
    return answer.state;
  };

  it('asks to confirm, then takes it out of the setup nobody can open', async () => {
    expect(await stopServing()).toBe('stopped');

    const refused = await archive({ item, id: idOf(louvor) });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({
      error: code,
      blockers: [],
      removable: [{ ministryId: louvor.ministryId, ministryName: 'Louvor' }],
    });

    const archived = await archive({
      item,
      id: idOf(louvor),
      payload: CONFIRMED,
    });
    expect(archived.statusCode).toBe(204);
    const lines = linesOf(await everyUsualSetup(), louvor.morningBlockId);
    expect(lines).toEqual([
      expect.objectContaining({ roleId: louvor.keptRoleId }),
    ]);
  });

  it('still blocks while it is stopping: the setup is open to edit', async () => {
    const { eventId } = await louvor.staffedEvent({
      title: 'Culto',
      day: 8,
      bounds: ['09:00', '10:00'],
      blocks: [{ label: 'Primeiro', bounds: ['09:00', '10:00'] }],
    });
    // Only the setup uses the item; the Event keeps the Ministry stopping.
    await db.delete(shiftRequirement);
    expect(eventId).toBeDefined();
    expect(await stopServing()).toBe('stopping');

    const refused = await archive({
      item,
      id: idOf(louvor),
      payload: CONFIRMED,
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().blockers).toHaveLength(2);
    expect(refused.json().removable).toBeUndefined();
  });
});

describe.each(items)('archiving a $item while Volunteer Scheduling is on', ({
  item,
  code,
  idOf,
}) => {
  it('refuses with the Configuração padrão blockers as before, even confirmed', async () => {
    const before = await everyUsualSetup();

    for (const payload of [undefined, CONFIRMED]) {
      const response = await archive({ item, id: idOf(louvor), payload });

      expect(response.statusCode).toBe(409);
      expect(response.json()).toEqual({
        error: code,
        message: expect.any(String),
        blockers: [louvor.morningBlockId, louvor.nightBlockId]
          .sort()
          .map((templateTimeBlockId) => ({
            kind: 'usual_setup',
            ministryId: louvor.ministryId,
            ministryName: 'Louvor',
            templateTimeBlockId,
          })),
      });
    }
    expect(await everyUsualSetup()).toEqual(before);
    expect(await archivedAt(item, idOf(louvor))).toBeNull();
  });
});

describe.each(
  items,
)('archiving a $item while an Admin turns Volunteer Scheduling on', ({
  item,
  code,
  idOf,
}) => {
  it('turn-on first: the archive reads it on and refuses as before', async () => {
    await switchTo(false);
    const before = await everyUsualSetup();

    const [turned, archived] = (await raceOnChurchLock({
      churchId: CHURCH,
      racers: [
        () => turn({ isOn: true }),
        () => archive({ item, id: idOf(louvor), payload: CONFIRMED }),
      ],
    })) as [Reply, Reply];

    expect(turned.statusCode).toBe(200);
    expect(archived.statusCode).toBe(409);
    expect(archived.json()).toMatchObject({
      error: code,
      blockers: [
        expect.objectContaining({ kind: 'usual_setup' }),
        expect.objectContaining({ kind: 'usual_setup' }),
      ],
    });
    expect(archived.json().removable).toBeUndefined();
    expect(await everyUsualSetup()).toEqual(before);
    expect(await archivedAt(item, idOf(louvor))).toBeNull();
  });
});

describe('a confirmed archive that fails after the lines are removed', () => {
  /** The archive's last write fails, once it has seen the lines gone in its own transaction. */
  const failAfterRemoval = async (tx: TransactionContext) => {
    const seen = await getClient({ db, tx })
      .select({ headcounts: usualSetup.headcounts })
      .from(usualSetup)
      .where(eq(usualSetup.ministryId, louvor.ministryId));
    expect(seen.flatMap(({ headcounts }) => headcounts)).toHaveLength(1);
    throw new Error('planted failure after the removal');
  };
  const shared = () => ({
    ministryRepository: new DrizzleMinistryRepository({
      db,
      reviewAnswers: [],
    }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    archiveBlockerAnswers: [new DrizzleSchedulingArchiveBlockers({ db })],
    churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
    churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
  });
  const scope = () => ({
    churchId: CHURCH as never,
    ministryId: louvor.ministryId as never,
    confirmRemoval: true,
  });

  it('leaves the Role and its lines as they were', async () => {
    await switchTo(false);
    const before = await everyUsualSetup();
    const roleRepository = new DrizzleRoleRepository({ db });
    roleRepository.archive = ({ tx }) => failAfterRemoval(tx);
    const manager = new DbMinistryRoleManager({ ...shared(), roleRepository });

    await expect(
      manager.archive({ ...scope(), roleId: louvor.roleId as never }),
    ).rejects.toThrow('planted failure after the removal');

    expect(await everyUsualSetup()).toEqual(before);
    expect(await archivedAt('role', louvor.roleId)).toBeNull();
  });

  it('leaves the Sector and its lines as they were', async () => {
    await switchTo(false);
    const before = await everyUsualSetup();
    const sectorRepository = new DrizzleSectorRepository({ db });
    sectorRepository.markArchived = ({ tx }) => failAfterRemoval(tx);
    const manager = new DbSectorManager({ ...shared(), sectorRepository });

    await expect(
      manager.archive({ ...scope(), sectorId: louvor.sectorId as never }),
    ).rejects.toThrow('planted failure after the removal');

    expect(await everyUsualSetup()).toEqual(before);
    expect(await archivedAt('sector', louvor.sectorId)).toBeNull();
  });
});
