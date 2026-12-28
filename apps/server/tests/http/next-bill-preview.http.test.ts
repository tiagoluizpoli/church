import {
  addMilliseconds,
  parseInstant,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { truncateAll } from '@/tests/integration/repositories/setup';
import {
  buildModuleChurches,
  buildPerson,
  CHURCH,
  DAY_MS,
  moduleCalls,
  NOW,
  neverTurnedOn,
} from '@/tests/test-support/church-modules';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

let server: UserHeaderApp;
const { change } = moduleCalls(() => server);

const preview = ({
  as = 'olga',
  changes = [],
}: {
  as?: string;
  changes?: unknown[];
} = {}) =>
  server.call({
    as,
    church: CHURCH,
    method: 'POST',
    path: '/church-settings/modules/next-bill',
    payload: { changes },
  });

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  setTestClock({ instant: NOW });
  await truncateAll();
  await buildModuleChurches();
  await buildPerson({ key: 'fin', roles: ['finance'] });
});

afterEach(() => {
  resetClock();
});

/** Olga, Ada, Abe, Pat and Fin: five `member` rows, the first Range. */
const FIRST_RANGE = { memberCount: 5, memberRange: { from: 0, upTo: 150 } };

/** The seeded Trial ends on 30/11: December is the first month charged. */
const DECEMBER_BILL = {
  issuedOn: '2026-12-01',
  dueOn: '2026-12-10',
  ...FIRST_RANGE,
  lines: [
    {
      module: 'scheduling',
      kind: 'full',
      days: 31,
      unitPriceReais: 50,
      amountCentavos: 5000,
    },
  ],
  notes: [],
  runningTrials: [{ module: 'scheduling', lastDay: '2026-11-30' }],
  totalCentavos: 5000,
};

describe('previewing the next Bill', () => {
  it.each([
    ['the Owner', 'olga'],
    ['a Finance holder', 'fin'],
  ])('answers %s with the Bill issued on the 1st', async (_who, as) => {
    const res = await preview({ as });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(DECEMBER_BILL);
  });

  it('refuses an Admin without Finance', async () => {
    const res = await preview({ as: 'ada' });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ error: 'FORBIDDEN' });
  });

  it('refuses a Module the Church can’t turn on or off', async () => {
    const res = await preview({ changes: [{ module: 'core', isOn: false }] });

    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: 'MODULE_NOT_SWITCHABLE' });
  });

  it('turning off once it costs money keeps only the month already started', async () => {
    // 12:00 on 10/12 in São Paulo: the turn-off waits for the month's end.
    setTestClock({
      instant: parseInstant({ value: '2026-12-10T15:00:00.000Z' }),
    });
    const changes = [{ module: 'scheduling', isOn: false }];

    const previewed = await preview({ changes });
    expect(previewed.json()).toEqual({
      ...DECEMBER_BILL,
      issuedOn: '2027-01-01',
      dueOn: '2027-01-10',
      lines: [],
      runningTrials: [],
      totalCentavos: 0,
    });
    expect((await change({ as: 'olga', changes })).statusCode).toBe(200);
    expect((await preview()).json()).toEqual(previewed.json());
  });

  it('turning on for the first time gives a note naming the Bill where charging starts', async () => {
    await neverTurnedOn();
    // 12:00 on 15/11 in São Paulo: free to 14/12, costing money from 15/12.
    setTestClock({
      instant: parseInstant({ value: '2026-11-15T15:00:00.000Z' }),
    });
    const changes = [{ module: 'scheduling', isOn: true }];

    const previewed = await preview({ changes });
    expect(previewed.json()).toEqual({
      ...DECEMBER_BILL,
      lines: [],
      notes: [
        {
          module: 'scheduling',
          chargeableFrom: '2026-12-15',
          firstBillOn: '2027-01-01',
        },
      ],
      runningTrials: [{ module: 'scheduling', lastDay: '2026-12-14' }],
      totalCentavos: 0,
    });
    expect((await change({ as: 'olga', changes })).statusCode).toBe(200);
    expect((await preview()).json()).toEqual(previewed.json());
  });

  it('turning on again after the Trial charges this month’s rest and the next', async () => {
    await change({
      as: 'olga',
      changes: [{ module: 'scheduling', isOn: false }],
    });
    // 07:00 on 28/12 in São Paulo, after the Trial.
    setTestClock({
      instant: addMilliseconds({ instant: NOW, milliseconds: 57 * DAY_MS }),
    });
    const changes = [{ module: 'scheduling', isOn: true }];

    const previewed = await preview({ changes });
    expect(previewed.json()).toEqual({
      ...DECEMBER_BILL,
      issuedOn: '2027-01-01',
      dueOn: '2027-01-10',
      lines: [
        {
          module: 'scheduling',
          kind: 'pro-rated',
          days: 4,
          unitPriceReais: 50,
          amountCentavos: 645,
        },
        { ...DECEMBER_BILL.lines[0], days: 31 },
      ],
      runningTrials: [],
      totalCentavos: 5645,
    });
    expect((await change({ as: 'olga', changes })).statusCode).toBe(200);
    expect((await preview()).json()).toEqual(previewed.json());
  });

  it('names no running Trial for a Module turned off inside it', async () => {
    const changes = [{ module: 'scheduling', isOn: false }];

    expect((await preview({ changes })).json().runningTrials).toEqual([]);
  });

  it('changes nothing', async () => {
    await preview({ changes: [{ module: 'scheduling', isOn: false }] });

    expect((await preview()).json()).toEqual(DECEMBER_BILL);
  });
});
