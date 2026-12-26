import { randomUUID } from 'node:crypto';
import * as schema from '@church/db';
import { notification, outboxMessage } from '@church/db';
import { parseInstant, setTestClock } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { inboxKinds } from '@/main/di/notification-kinds';
import { DrizzleNotificationRepository } from '@/modules/core/infrastructure/repositories/drizzle-notification.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry } from '@/seeds/builders/ministry';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  type AccountDeletionApp,
  requestDeletion,
  seedAccount,
  signIn,
  startAccountDeletionApp,
} from '@/tests/test-support/account-deletion-app';
import {
  connect,
  waitForWaiters,
} from '@/tests/test-support/church-lock-holder';

/**
 * Race R10 of spec #1545 (ticket #1777): a message naming her is being sent
 * while she deletes her account. Whichever goes first, nothing the worker
 * read before can write her name back, and the message is neither lost nor
 * sent twice: it is handed back, cleaned, to be sent again.
 */

const NOW = parseInstant({ value: '2026-11-15T12:00:00Z' });
const CHURCH = '00000000-0000-4000-8000-0000000000d7';
const DELETED = 'Conta excluída';
const MARIA = 'Maria Quintela';
const WORDS = 'Obrigada por tudo, Ana';
/** The worker's claim on the message it is sending. */
const CLAIM = randomUUID();

let server: AccountDeletionApp;
const clients: pg.Client[] = [];

beforeAll(async () => {
  server = await startAccountDeletionApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  setTestClock({ instant: NOW });
  await truncateAll();
  await buildChurch({
    db,
    id: CHURCH,
    name: 'Igreja Alfa',
    slug: 'igreja-alfa',
    timezone: 'UTC',
  });
});

afterEach(async () => {
  for (const client of clients.splice(0)) await client.end();
});

/** A connection of its own, as a drainer on another process holds. */
async function worker() {
  const client = await connect();
  clients.push(client);
  const workerDb = drizzle(client, { schema });
  return {
    client,
    db: workerDb,
    notifications: new DrizzleNotificationRepository({
      db: workerDb,
      inboxKinds,
    }),
    outbox: new DrizzleOutboxRepository({ db: workerDb }),
  };
}

const namesMaria = (mariaId: string) => [
  {
    userId: mariaId,
    names: ['actorName'],
    words: ['message'],
    ids: ['actorId'],
  },
];

/** Maria, who deletes her account; Ana, told that Maria removed her; one message being sent. */
async function seed() {
  const mariaId = randomUUID();
  const email = 'maria.quintela@races.test';
  await seedAccount({ id: mariaId, name: MARIA, email });
  const anaId = randomUUID();
  await buildUser({
    db,
    id: anaId,
    name: 'Ana Ribeiro',
    email: 'ana@races.test',
  });
  for (const userId of [randomUUID(), mariaId, anaId]) {
    if (userId !== mariaId && userId !== anaId) {
      await buildUser({
        db,
        id: userId,
        name: 'Olga Prado',
        email: `${userId}@races.test`,
      });
    }
    // Built as an admin, the Church's first one is its Owner.
    await buildChurchMembership({
      db,
      churchId: CHURCH,
      userId,
      accessLevel: userId === mariaId || userId === anaId ? 'member' : 'admin',
    });
  }
  const ministry = await buildMinistry({
    db,
    churchId: CHURCH,
    name: 'Louvor',
  });
  const data = {
    membershipId: randomUUID(),
    ministryId: ministry.id,
    actorId: mariaId,
    message: WORDS,
  };
  const facts = { ...data, ministryName: 'Louvor', actorName: MARIA };
  const sendingId = randomUUID();
  await db.insert(outboxMessage).values({
    id: sendingId,
    churchId: CHURCH,
    kind: 'notification',
    status: 'processing',
    claimToken: CLAIM,
    payload: {
      to: { userId: anaId, churchId: CHURCH },
      kind: 'ministry_removed',
      data,
    },
    namedPeople: namesMaria(mariaId),
    scheduledFor: new Date('2026-11-15T11:59:00Z'),
    correlationId: randomUUID(),
  });
  const cookie = await signIn({ app: server.app, email });
  // What the worker read when it claimed the row, before the deletion.
  const stale = {
    recipientId: anaId,
    scopeId: CHURCH,
    payload: { kind: 'ministry_removed', data: facts },
    tags: [ministry.id],
    sourceOutboxId: sendingId,
    claimToken: CLAIM,
  };
  return { mariaId, anaId, cookie, sendingId, stale, facts };
}

const inboxOf = (sourceOutboxId: string) =>
  db
    .select()
    .from(notification)
    .where(eq(notification.sourceOutboxId, sourceOutboxId));

const rowOf = async (id: string) =>
  (await db.select().from(outboxMessage).where(eq(outboxMessage.id, id)))[0];

describe('a message naming her is being sent (R10)', () => {
  it('waits for a worker writing its Notification, then cleans what it wrote', async () => {
    const { cookie, sendingId, stale } = await seed();
    const sender = await worker();
    const probe = await connect();
    clients.push(probe);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let written = () => {};
    const wrote = new Promise<void>((resolve) => {
      written = resolve;
    });
    const sending = new DrizzleUnitOfWork({ db: sender.db }).run(async (tx) => {
      await sender.notifications.create({ ...stale, tx });
      written();
      await held;
    });
    await wrote;

    const deleting = requestDeletion({ app: server.app, cookie });
    await waitForWaiters({
      holder: probe,
      count: 1,
      query: 'from "outbox_message"%for update',
    });
    release();
    await sending;
    const response = await deleting;

    expect(response.statusCode, response.body).toBe(200);
    const inbox = await inboxOf(sendingId);
    expect(inbox).toEqual([
      expect.objectContaining({
        data: expect.objectContaining({ actorName: DELETED }),
        namedPeople: [],
      }),
    ]);
    expect(JSON.stringify(inbox)).not.toContain(MARIA);
    expect(JSON.stringify(inbox)).not.toContain(WORDS);
    // Handed back, cleaned: sent again later, once.
    const row = await rowOf(sendingId);
    expect(row?.status).toBe('pending');
    expect(JSON.stringify(row?.payload)).not.toContain(WORDS);
  });

  it("refuses the worker's writes once the deletion has cleaned the message", async () => {
    const { mariaId, anaId, cookie, sendingId, stale, facts } = await seed();
    // Another of Ana's Notifications naming Maria, held so the deletion stops
    // after cleaning the messages, before it commits.
    const sentId = randomUUID();
    await db.insert(outboxMessage).values({
      id: sentId,
      churchId: CHURCH,
      kind: 'notification',
      status: 'sent',
      payload: {
        to: { userId: anaId, churchId: CHURCH },
        kind: 'ministry_removed',
        data: {},
      },
      scheduledFor: new Date('2026-11-14T12:00:00Z'),
      correlationId: randomUUID(),
    });
    const [held] = await db
      .insert(notification)
      .values({
        userId: anaId,
        churchId: CHURCH,
        kind: 'ministry_removed',
        data: facts,
        namedPeople: namesMaria(mariaId),
        sourceOutboxId: sentId,
      })
      .returning();
    const holder = await connect();
    clients.push(holder);
    await holder.query('BEGIN');
    await holder.query('SELECT id FROM notification WHERE id = $1 FOR UPDATE', [
      held?.id,
    ]);
    const inbox = await worker();
    const facter = await worker();

    const deleting = requestDeletion({ app: server.app, cookie });
    await waitForWaiters({
      holder,
      count: 1,
      query: 'from "notification"%for update',
    });
    const creating = inbox.notifications.create(stale).then(
      () => 'written',
      (error: Error) => error.message,
    );
    const recording = new DrizzleUnitOfWork({ db: facter.db })
      .run((tx) =>
        facter.outbox.recordDeliveryFacts({
          id: sendingId,
          claimToken: CLAIM,
          facts,
          tx,
        }),
      )
      .then(
        () => 'written',
        (error: Error) => error.message,
      );
    await waitForWaiters({ holder, count: 3, query: '' });
    await holder.query('COMMIT');
    const response = await deleting;

    expect(response.statusCode, response.body).toBe(200);
    expect(await creating).toMatch(/not being sent/);
    expect(await recording).toMatch(/no longer being sent/);
    expect(await inboxOf(sendingId)).toEqual([]);
    // The worker's own bookkeeping, as on its last allowed attempt.
    const isSettled = await new DrizzleUnitOfWork({ db: facter.db }).run((tx) =>
      facter.outbox.markFailed({
        id: sendingId,
        claimToken: CLAIM,
        lastError: 'inbox: refused',
        attempts: 99,
        status: 'failed',
        tx,
      }),
    );
    expect(isSettled).toBe(false);
    const row = await rowOf(sendingId);
    expect(row?.status).toBe('pending');
    expect(row?.attempts).toBe(0);
    expect(JSON.stringify(row)).not.toContain(MARIA);
    expect(JSON.stringify(row)).not.toContain(WORDS);
  });
});
