import { priceTable, termsAcceptance, termsVersion, user } from '@church/db';
import { parseInstant, resetClock, setTestClock, toDate } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { buildSchedulingOn, PROVISIONAL_TERMS } from '@/seeds/builders/billing';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  actionsOf,
  auditsOf,
  buildModuleChurches,
  CHURCH,
  moduleCalls,
  modulesOnWithoutTrial,
  NOW,
  neverTurnedOn,
  stateOf,
  termsAcceptancesOf,
  termsNeverAccepted,
  trialsOf,
} from '@/tests/test-support/church-modules';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

let server: UserHeaderApp;
const { read, change, turn } = moduleCalls(() => server);
const { version } = PROVISIONAL_TERMS;
const TURN_ON = [{ module: 'scheduling', isOn: true }];

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

/** A Church from before the Terms: nothing on, nothing accepted. */
beforeEach(async () => {
  setTestClock({ instant: NOW });
  await truncateAll();
  await buildModuleChurches();
  await neverTurnedOn();
  await termsNeverAccepted();
});

afterEach(async () => {
  resetClock();
  expect(await modulesOnWithoutTrial()).toEqual([]);
});

const termsOf = async (answer: ReturnType<typeof read>) =>
  ((await answer).json() as { terms: unknown }).terms;

const refusal = { error: 'TERMS_NOT_ACCEPTED' };

/** Nothing was written: still off, no Trial, nothing accepted, no audit. */
async function expectNothingChanged() {
  expect(await stateOf()).toBeUndefined();
  expect(await trialsOf()).toEqual([]);
  expect(await termsAcceptancesOf()).toEqual([]);
  expect(await auditsOf()).toEqual([]);
}

describe('the Terms of Use on Módulos', () => {
  it('reads the current version, not accepted; only the Owner may accept it', async () => {
    expect(await termsOf(read({ as: 'olga' }))).toEqual({
      version,
      isAccepted: false,
      mayAccept: true,
      announced: null,
    });
    expect(await termsOf(read({ as: 'ada' }))).toEqual({
      version,
      isAccepted: false,
      mayAccept: false,
      announced: null,
    });
  });

  it('names the version announced next, until it takes effect and needs accepting', async () => {
    const effectiveFrom = '2026-12-15T03:00:00.000Z';
    await db.insert(termsVersion).values({
      version: '2',
      announcedAt: toDate({ instant: NOW }),
      effectiveFrom: new Date(effectiveFrom),
    });

    expect(await termsOf(read({ as: 'olga' }))).toEqual({
      version,
      isAccepted: false,
      mayAccept: true,
      announced: { version: '2', effectiveFrom },
    });

    setTestClock({ instant: parseInstant({ value: effectiveFrom }) });
    expect(await termsOf(read({ as: 'olga' }))).toEqual({
      version: '2',
      isAccepted: false,
      mayAccept: true,
      announced: null,
    });
  });

  it('refuses an Admin a paid Module before the Owner accepts, and changes nothing', async () => {
    const response = await turn({ as: 'ada', isOn: true });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject(refusal);
    await expectNothingChanged();
  });

  it("ignores an Admin's accepted version", async () => {
    const response = await change({
      as: 'ada',
      changes: TURN_ON,
      acceptedTermsVersion: version,
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject(refusal);
    await expectNothingChanged();
  });

  it('refuses the Owner without the acceptance', async () => {
    const response = await turn({ as: 'olga', isOn: true });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject(refusal);
    await expectNothingChanged();
  });

  it('refuses a version that is not the current one, and accepts nothing', async () => {
    const response = await change({
      as: 'olga',
      changes: TURN_ON,
      acceptedTermsVersion: '0',
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject(refusal);
    await expectNothingChanged();
  });

  it('lets the Owner accept and turn on in one request, audited', async () => {
    const response = await change({
      as: 'olga',
      changes: TURN_ON,
      acceptedTermsVersion: version,
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.terms).toEqual({
      version,
      isAccepted: true,
      mayAccept: true,
      announced: null,
    });
    expect(body.modules[0]).toMatchObject({ module: 'scheduling', isOn: true });
    expect(await termsAcceptancesOf()).toEqual([
      {
        churchId: CHURCH,
        version,
        acceptedById: 'olga',
        acceptedAt: toDate({ instant: NOW }),
      },
    ]);
    expect(await actionsOf()).toEqual([
      ['terms_accepted', 'olga'],
      ['module_turned_on', 'olga'],
    ]);
    const [accepted] = await auditsOf();
    expect(accepted?.details).toEqual({ version });
  });

  it('accepts nothing when the turn-on is refused for another reason: all or none', async () => {
    await db.delete(priceTable);

    const response = await change({
      as: 'olga',
      changes: TURN_ON,
      acceptedTermsVersion: version,
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ error: 'MODULE_PRICE_MISSING' });
    await expectNothingChanged();
  });

  it('lets an Admin turn a paid Module on once the Owner accepted', async () => {
    await change({
      as: 'olga',
      changes: TURN_ON,
      acceptedTermsVersion: version,
    });
    await turn({ as: 'ada', isOn: false });

    const response = await turn({ as: 'ada', isOn: true });

    expect(response.statusCode).toBe(200);
    expect(await termsOf(read({ as: 'ada' }))).toEqual({
      version,
      isAccepted: true,
      mayAccept: false,
      announced: null,
    });
  });

  it('keeps a Module already on working without an acceptance', async () => {
    // On from before the Terms, as the migration found every such Church.
    await buildSchedulingOn({
      db,
      churchId: CHURCH,
      timezone: 'America/Sao_Paulo',
    });
    await termsNeverAccepted();

    const again = await turn({ as: 'ada', isOn: true });
    expect(again.statusCode).toBe(200);
    expect(await stateOf()).toMatchObject({ isOn: true });

    const off = await turn({ as: 'ada', isOn: false });
    expect(off.statusCode).toBe(200);
    expect(await stateOf()).toMatchObject({ isOn: false });
  });
});

describe('a Terms acceptance when its User is deleted', () => {
  it('clears who accepted and keeps the version and the time', async () => {
    const acceptedAt = toDate({ instant: NOW });
    await db
      .insert(termsAcceptance)
      .values({ churchId: CHURCH, version, acceptedById: 'pat', acceptedAt });

    await db.delete(user).where(eq(user.id, 'pat'));

    expect(await termsAcceptancesOf()).toEqual([
      { churchId: CHURCH, version, acceptedById: null, acceptedAt },
    ]);
  });
});
