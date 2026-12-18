import { ministry, organization, user, volunteer } from '@church/db';
import { RulesAccess } from '@lunalabs/permissions';
import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PERSONA_KEYS,
  type PersonaKey,
} from '@/tests/http/authorization-matrix/personas';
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
 * the rules the real server sends, beside the answer the three old fields give
 * today, for every persona. Nobody may see a different screen.
 */

interface PersonaAnswers {
  /** What each question answers, by its name. */
  old: Record<string, boolean>;
  new: Record<string, boolean>;
}

let world: MatrixWorld;
let ministries: Labelled[];
const answers = new Map<PersonaKey, PersonaAnswers>();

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
  const found: PersonaAnswers = { old: {}, new: {} };
  for (const question of screenQuestions({
    churchId: answer?.churchId ?? '',
    ministries,
    subjects,
  })) {
    found.old[question.name] = answer ? question.old(answer) : false;
    found.new[question.name] = Boolean(question.asks(access));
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
    answers.set(key, askAll(key, await readCapabilities(key)));
  }
}, 120_000);

afterAll(async () => {
  await world.app.close();
});

describe('the rules in the capabilities answer', () => {
  it.each(
    PERSONA_KEYS,
  )('%s: every question asked of the rules answers as the old fields do', (key) => {
    const found = answers.get(key);
    expect(found?.new).toEqual(found?.old);
  });

  it.each(
    PERSONA_KEYS,
  )('%s: every question asked of the rules answers as written out', (key) => {
    const found = answers.get(key)?.new ?? {};
    const { asked, yes } = EXPECTED_ANSWERS[key];
    expect(Object.keys(found)).toHaveLength(asked);
    expect(
      Object.entries(found)
        .filter(([, answer]) => answer)
        .map(([name]) => name),
    ).toEqual(yes);
  });

  it('asks something each persona is refused and something somebody holds', () => {
    const all = [...answers.values()].flatMap(({ old }) => Object.values(old));
    expect(all).toContain(true);
    expect(all).toContain(false);
    const questions = Object.keys(answers.get('churchOwner')?.old ?? {});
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
