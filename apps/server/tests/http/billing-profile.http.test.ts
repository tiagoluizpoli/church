import {
  billingProfile,
  churchAddress,
  churchLegalProfile,
  churchModule,
} from '@church/db';
import { resetClock, setTestClock } from '@lunalabs/time';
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
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  connect,
  waitForWaiters,
} from '@/tests/test-support/church-lock-holder';
import {
  auditsOf,
  buildModuleChurches,
  buildPerson,
  CHURCH,
  NOW,
  OTHER_CHURCH,
  SEEDED_TRIAL,
  trialsOf,
} from '@/tests/test-support/church-modules';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

let server: UserHeaderApp;

const read = (as: string) =>
  server.call({ as, church: CHURCH, method: 'GET', path: '/billing/profile' });

const save = (as: string, payload: object) =>
  server.call({
    as,
    church: CHURCH,
    method: 'PUT',
    path: '/billing/profile',
    payload,
  });

const ADDRESS = {
  street: 'Rua das Flores',
  number: '120',
  complement: 'Sala 2',
  bairro: 'Centro',
  city: 'Campinas',
  uf: 'SP',
  cep: '13010-001',
};

const profileWith = (documentType: string, document: string) => ({
  legalName: 'Igreja Semente',
  documentType,
  document,
  email: 'Tesouraria@Semente.test',
  address: ADDRESS,
});

/** What a save of `profileWith` answers and reads back, as stored. */
const savedAs = (documentType: string, document: string) => ({
  saved: true,
  paidModuleOn: true,
  courtesyHidesAlert: false,
  savedAt: '2026-11-01T10:00:00.000Z',
  legalName: 'Igreja Semente',
  documentType,
  document,
  email: 'tesouraria@semente.test',
  address: { ...ADDRESS, cep: '13010001' },
});

async function buildLegalDetails() {
  await db.insert(churchLegalProfile).values({
    churchId: CHURCH,
    legalName: 'Igreja Semente do Brasil',
    documentNumber: '11222333000181',
  });
  await db.insert(churchAddress).values({
    churchId: CHURCH,
    street: 'Avenida Brasil',
    number: 's/n',
    bairro: 'Jardim',
    city: 'Campinas',
    uf: 'SP',
    cep: '13020000',
    isMain: true,
    position: 0,
  });
}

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

describe('reading the Billing Profile', () => {
  const PREFILL = {
    saved: false,
    paidModuleOn: true,
    courtesyHidesAlert: false,
    savedAt: null,
    legalName: 'Igreja Semente do Brasil',
    documentType: 'cnpj',
    document: '11222333000181',
    email: null,
    address: {
      street: 'Avenida Brasil',
      number: 's/n',
      complement: null,
      bairro: 'Jardim',
      city: 'Campinas',
      uf: 'SP',
      cep: '13020000',
    },
  };

  it.each([
    ['olga', 'the Owner'],
    ['fin', 'a Finance-only holder'],
  ])('%s (%s) reads the prefill from the Legal Profile and Main Address', async (as) => {
    await buildLegalDetails();
    const res = await read(as);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(PREFILL);
  });

  it('a Church Core knows nothing about prefills nothing', async () => {
    const res = await read('olga');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      saved: false,
      paidModuleOn: true,
      courtesyHidesAlert: false,
      savedAt: null,
      legalName: null,
      documentType: null,
      document: null,
      email: null,
      address: null,
    });
  });

  it('says a paid Module is on while Volunteer Scheduling is in its Trial', async () => {
    expect(await trialsOf()).toMatchObject([
      { lastDay: new Date(SEEDED_TRIAL.trial.lastDay) },
    ]);
    const res = await read('fin');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ saved: false, paidModuleOn: true });
  });

  it('says no paid Module is on once Volunteer Scheduling is off', async () => {
    await db
      .update(churchModule)
      .set({ isOn: false, changedAt: new Date() })
      .where(eq(churchModule.churchId, CHURCH));
    const res = await read('fin');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ saved: false, paidModuleOn: false });
  });

  it('an Admin is refused, and so is a member', async () => {
    await buildLegalDetails();
    for (const as of ['ada', 'pat']) {
      const res = await read(as);
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ error: 'FORBIDDEN' });
    }
  });

  it('a Finance-only holder still may not open the Church settings', async () => {
    const res = await server.call({
      as: 'fin',
      church: CHURCH,
      method: 'GET',
      path: '/church-settings',
    });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ error: 'FORBIDDEN' });
  });

  it("another Church's Owner reads their own Church's, not this one", async () => {
    await buildLegalDetails();
    const res = await server.call({
      as: 'bea',
      church: OTHER_CHURCH,
      method: 'GET',
      path: '/billing/profile',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ saved: false, legalName: null });
  });
});

describe('saving the Billing Profile', () => {
  it.each([
    ['cpf', '529.982.247-25', '52998224725', 'a masked CPF'],
    ['cnpj', '12.ABC.345/01DE-35', '12ABC34501DE35', 'the alphanumeric CNPJ'],
    ['cnpj', '12.abc.345/01de-35', '12ABC34501DE35', 'it in lowercase'],
    ['cnpj', '11.222.333/0001-81', '11222333000181', 'a numeric CNPJ'],
  ])('%s %s is saved as %s (%s) and read back', async (type, typed, stored) => {
    await buildLegalDetails();
    const res = await save('fin', profileWith(type, typed));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(savedAs(type, stored));
    const back = await read('olga');
    expect(back.json()).toEqual(savedAs(type, stored));
  });

  it.each([
    ['cnpj', '12.ABC.345/01DE-45', 'a CNPJ check digit one off'],
    ['cnpj', '11.222.333/0001-82', 'a numeric CNPJ check digit one off'],
    ['cpf', '529.982.247-26', 'a CPF check digit one off'],
    ['cpf', '12.ABC.345/01DE-35', 'a CNPJ sent as a CPF'],
  ])('%s %s is refused (%s) and nothing is saved', async (type, typed) => {
    await buildLegalDetails();
    const res = await save('olga', profileWith(type, typed));
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: 'DOCUMENT_INVALID' });
    expect(await db.select().from(billingProfile)).toEqual([]);
    expect((await read('olga')).json()).toMatchObject({ saved: false });
    expect(await auditsOf()).toEqual([]);
  });

  it('a second save replaces the first', async () => {
    await save('olga', profileWith('cpf', '529.982.247-25'));
    const res = await save('fin', profileWith('cnpj', '11222333000181'));
    expect(res.statusCode).toBe(200);
    expect((await read('fin')).json()).toEqual(
      savedAs('cnpj', '11222333000181'),
    );
    expect(await db.select().from(billingProfile)).toHaveLength(1);
  });

  it('who saved it and when are audited, without the document', async () => {
    await save('fin', profileWith('cnpj', '12.ABC.345/01DE-35'));
    const audits = await auditsOf();
    expect(
      audits.map(({ action, actorId, subjectId, details, timestamp }) => ({
        action,
        actorId,
        subjectId,
        details,
        timestamp: timestamp.toISOString(),
      })),
    ).toEqual([
      {
        action: 'billing_profile_saved',
        actorId: 'fin',
        subjectId: null,
        details: null,
        timestamp: '2026-11-01T10:00:00.000Z',
      },
    ]);
    expect(JSON.stringify(audits)).not.toContain('12ABC34501DE35');
  });

  it('an Admin may not save it, and nothing is written', async () => {
    const res = await save('ada', profileWith('cpf', '529.982.247-25'));
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ error: 'FORBIDDEN' });
    expect(await db.select().from(billingProfile)).toEqual([]);
  });

  it('a Finance holder revoked while the save waits on the Church lock is refused', async () => {
    const holder = await connect();
    try {
      await holder.query('BEGIN');
      await holder.query(
        'SELECT id FROM church WHERE id = $1 FOR NO KEY UPDATE',
        [CHURCH],
      );
      await holder.query(
        `DELETE FROM access_grant
         WHERE church_id = $1 AND user_id = 'fin' AND role = 'finance'`,
        [CHURCH],
      );
      // Its first check still reads the grant, then it waits on the lock.
      const saving = save('fin', profileWith('cpf', '529.982.247-25'));
      await waitForWaiters({
        holder,
        count: 1,
        query: 'from "church"%for no key update',
      });
      await holder.query('COMMIT');
      const res = await saving;

      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ error: 'FORBIDDEN' });
      expect(await db.select().from(billingProfile)).toEqual([]);
      expect(await auditsOf()).toEqual([]);
    } finally {
      await holder.end();
    }
  });

  it("saving one Church's leaves another's alone", async () => {
    await save('olga', profileWith('cpf', '529.982.247-25'));
    expect(
      await db
        .select()
        .from(billingProfile)
        .where(eq(billingProfile.churchId, OTHER_CHURCH)),
    ).toEqual([]);
  });
});
