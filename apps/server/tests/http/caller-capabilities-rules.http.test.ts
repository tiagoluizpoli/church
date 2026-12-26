import {
  churchModule,
  db,
  member,
  ministry,
  organization,
  user,
  volunteer,
} from '@church/db';
import { RulesAccess } from '@lunalabs/permissions';
import { and, asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PERSONA_KEYS,
  type PersonaKey,
} from '@/tests/http/authorization-matrix/personas';
import { runRolledBack } from '@/tests/http/authorization-matrix/rolled-back-case';
import { turnSchedulingOff } from '@/tests/http/authorization-matrix/scheduling-off';
import {
  buildMatrixWorld,
  type MatrixWorld,
} from '@/tests/http/authorization-matrix/world';
import { EXPECTED_ANSWERS } from '@/tests/http/caller-capabilities-expected';
import {
  type CallerAnswer,
  type ChurchHeldRecords,
  type Labelled,
  type OwnPermission,
  screenQuestions,
} from '@/tests/http/caller-capabilities-screens';
import { testDb } from '@/tests/integration/repositories/setup';

/**
 * The browser's questions (the spec's screens table, #1727's included) asked of
 * the rules the real server sends, for every persona, against the answers they
 * gave while the three old fields still stood beside them. Nobody may see a
 * different screen.
 */

/** What each question answers, by its name. */
type PersonaAnswers = Record<string, boolean>;

let world: MatrixWorld;
let ministries: Labelled[];
const answers = new Map<PersonaKey, PersonaAnswers>();
/** Each persona's answer, read before any case turned anything off. */
const firstRead = new Map<PersonaKey, CallerAnswer | null>();

async function readCapabilities(key: PersonaKey): Promise<CallerAnswer | null> {
  const { cookie } = world.personas[key];
  const response = await world.app.inject({
    method: 'GET',
    url: '/api/v1/caller-capabilities',
    headers: cookie ? { cookie } : {},
  });
  return response.statusCode === 200 ? (response.json() as CallerAnswer) : null;
}

function askAll(key: PersonaKey, answer: CallerAnswer | null): PersonaAnswers {
  const { userId } = world.personas[key];
  const owner = world.personas.churchOwner.userId;
  const subjects: Labelled[] = [
    ...(owner ? [{ id: owner, label: 'the Owner' }] : []),
    ...(userId && userId !== owner
      ? [{ id: userId, label: 'themselves' }]
      : []),
  ];
  const access = new RulesAccess<ChurchHeldRecords, OwnPermission>({
    rules: answer?.rules,
    scopeId: answer?.churchId ?? '',
  });
  const found: PersonaAnswers = {};
  for (const question of screenQuestions({
    churchId: answer?.churchId ?? '',
    ministries,
    subjects,
  })) {
    found[question.name] = Boolean(question.asks(access));
  }
  return found;
}

beforeAll(async () => {
  world = await buildMatrixWorld();
  // Named by Church and name, which every run of the seed gives again.
  const rows = await testDb
    .select({ id: ministry.id, name: ministry.name, slug: organization.slug })
    .from(ministry)
    .innerJoin(organization, eq(organization.id, ministry.churchId))
    .orderBy(asc(organization.slug), asc(ministry.name), asc(ministry.id));
  ministries = rows.map(({ id, name, slug }) => ({
    id,
    label: `${slug}/${name}`,
  }));
  for (const key of PERSONA_KEYS) {
    const answer = await readCapabilities(key);
    firstRead.set(key, answer);
    answers.set(key, askAll(key, answer));
  }
}, 120_000);

afterAll(async () => {
  await world.app.close();
});

describe('the rules in the capabilities answer', () => {
  it.each(
    PERSONA_KEYS,
  )('%s: every question asked of the rules answers as written out', (key) => {
    const found = answers.get(key) ?? {};
    const { asked, yes } = EXPECTED_ANSWERS[key];
    expect(Object.keys(found)).toHaveLength(asked);
    expect(
      Object.entries(found)
        .filter(([, answer]) => answer)
        .map(([name]) => name),
    ).toEqual(yes);
  });

  it('asks something each persona is refused and something somebody holds', () => {
    const all = [...answers.values()].flatMap(Object.values);
    expect(all).toContain(true);
    expect(all).toContain(false);
    const questions = Object.keys(answers.get('churchOwner') ?? {});
    // One per place of the screens table, and each record question per Ministry.
    expect(questions.length).toBeGreaterThan(ministries.length * 4);
    // Each question has a name of its own, the same on every run.
    const labels = ministries.map(({ label }) => label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it.each(
    PERSONA_KEYS,
  )("%s: the answer names nobody else, and no Volunteer profile's id", async (key) => {
    const { userId } = world.personas[key];
    const body = JSON.stringify(await readCapabilities(key));
    const users = await testDb
      .select({ id: user.id, email: user.email })
      .from(user);
    const volunteers = await testDb
      .select({ id: volunteer.id })
      .from(volunteer);
    const others = users.filter(({ id }) => id !== userId);
    for (const { id, email } of others) {
      expect(body, email).not.toContain(id);
      expect(body).not.toContain(email);
    }
    for (const { id } of volunteers) expect(body).not.toContain(id);
  });

  it.each(
    PERSONA_KEYS,
  )("%s: the answer names the caller's own Church Member id, null without one", async (key) => {
    const { userId } = world.personas[key];
    const answer = firstRead.get(key) ?? null;
    const [own] = await testDb
      .select({ id: member.id })
      .from(member)
      .where(
        and(
          eq(member.userId, userId ?? ''),
          eq(member.organizationId, answer?.churchId ?? world.seeded.church.id),
        ),
      );
    // Signed out, or in no Church: no answer at all.
    expect(answer?.memberId).toBe(answer ? (own?.id ?? null) : undefined);
  });

  it('names a Finance-only holder their own Church Member id', () => {
    expect(firstRead.get('financeOnly')?.memberId).toEqual(expect.any(String));
  });

  it("names the Modules that are on in the caller's Active Church", async () => {
    const admin = await readCapabilities('churchAdmin');
    const secondAdmin = await readCapabilities('secondChurchAdmin');
    expect(admin?.modulesOn).toEqual(['scheduling']);
    expect(secondAdmin?.modulesOn).toEqual(['scheduling']);
  });

  it.each(
    PERSONA_KEYS.filter((key) => key !== 'signedOut' && key !== 'noChurch'),
  )('%s: with Scheduling off, names it nowhere and keeps every other permission', async (key) => {
    const on = await readCapabilities(key);
    const off = await runRolledBack({
      pool: world.appPool,
      run: async () => {
        await turnSchedulingOff({ churchId: world.seeded.church.id });
        return readCapabilities(key);
      },
    });
    const names = (answer: CallerAnswer | null) =>
      [
        ...(answer?.rules.held ?? []).map(({ permission }) => permission),
        ...(answer?.rules.own ?? []),
      ].sort();
    const outsideScheduling = (answer: CallerAnswer | null) =>
      names(answer).filter((name) => !name.startsWith('scheduling:'));
    // Calls from a Church that has it on, or from one they left: as with it on.
    if (key === 'secondChurchAdmin' || key === 'staleMembership') {
      expect(off).toEqual(on);
      return;
    }
    expect(on?.modulesOn).toEqual(['scheduling']);
    expect(off?.modulesOn).toEqual([]);
    expect(names(off)).toEqual(outsideScheduling(on));
  });

  it.each(
    PERSONA_KEYS,
  )('%s: turned off and on again, gets the same answer: grants are untouched', async (key) => {
    const after = await runRolledBack({
      pool: world.appPool,
      run: async () => {
        await turnSchedulingOff({ churchId: world.seeded.church.id });
        const off = await readCapabilities(key);
        await db
          .update(churchModule)
          .set({ isOn: true, changedAt: new Date() })
          .where(eq(churchModule.churchId, world.seeded.church.id));
        return { off, on: await readCapabilities(key) };
      },
    });
    expect(after.on).toEqual(firstRead.get(key));
    expect(await readCapabilities(key)).toEqual(firstRead.get(key));
  });

  it('sends the own permissions by name, with no condition', async () => {
    const answer = await readCapabilities('volunteer');
    expect(answer?.rules.own).toEqual(
      expect.arrayContaining([
        'core:own-dashboard.view',
        'scheduling:own-schedule.view',
        'scheduling:own-availability.view',
      ]),
    );
    const heldNames = answer?.rules.held.map(({ permission }) => permission);
    for (const own of answer?.rules.own ?? []) {
      expect(heldNames).not.toContain(own);
    }
  });
});
