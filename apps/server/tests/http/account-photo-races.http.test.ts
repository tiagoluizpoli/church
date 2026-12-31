import type { LightMyRequestResponse } from 'fastify';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { DrizzleAccountDeletionRepository } from '@/modules/core/infrastructure/repositories/drizzle-account-deletion.repository';
import { DrizzleAccountPhotoRepository } from '@/modules/core/infrastructure/repositories/drizzle-account-photo.repository';
import { truncateAll } from '@/tests/integration/repositories/setup';
import {
  type AccountDeletionApp,
  requestDeletion,
  signIn,
  startAccountDeletionApp,
} from '@/tests/test-support/account-deletion-app';
import {
  addressOf,
  filesOf,
  type PhotoPerson,
  picture,
  removePhoto,
  signedInPhotoPerson,
  storedKey,
  uploadPhoto,
} from '@/tests/test-support/account-photo';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';
import {
  pauseCall,
  releasePausedCalls,
  waitForLockWaiter,
} from '@/tests/test-support/paused-calls';

/**
 * The races of spec #1773 (Testing Decisions), each in both orders, on two
 * real connections. The racer named first is held inside its transaction,
 * just before it writes the key, so it holds the User row's lock; the other
 * then runs until it waits on that lock or ends. Taking out the protection
 * each race names (the lock in `lockKey`, or deleting the file just written
 * when no User is found) makes it fail.
 */

type Reply = LightMyRequestResponse;

let server: AccountDeletionApp;

beforeAll(async () => {
  server = await startAccountDeletionApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  await truncateAll();
  server.storage.objects.clear();
});

/** Lets a held lockUser go, so a failed test strands no transaction. */
let releaseHeldLockUser = () => {};

afterEach(() => {
  releaseHeldLockUser();
  releasePausedCalls();
  vi.restoreAllMocks();
});

/** Runs until it waits on a lock, or ends because nothing made it wait. */
async function untilWaitingOrDone(request: Promise<Reply>): Promise<void> {
  const waiting = waitForLockWaiter();
  // Ending first leaves the wait to time out unseen.
  waiting.catch(() => undefined);
  await Promise.race([request, waiting]);
}

interface HeldFirstInput {
  /** Held just before it writes the key, under the User row's lock. */
  first: () => Promise<Reply>;
  second: () => Promise<Reply>;
}

/** The first holds the lock while the second comes; then both finish. */
async function heldFirst({ first, second }: HeldFirstInput) {
  const held = pauseCall(DrizzleAccountPhotoRepository.prototype, 'saveKey');
  const firstReply = first();
  await held.paused;
  const secondReply = second();
  await untilWaitingOrDone(secondReply);
  held.release();
  return Promise.all([firstReply, secondReply]);
}

/** pauseCall holds a call before it runs; this one holds lockUser after it locked. */
function holdAfterLockUser() {
  const prototype = DrizzleAccountDeletionRepository.prototype;
  const original = prototype.lockUser;
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reached = () => {};
  const paused = new Promise<void>((resolve) => {
    reached = resolve;
  });
  vi.spyOn(prototype, 'lockUser').mockImplementation(async function (
    this: DrizzleAccountDeletionRepository,
    input,
  ) {
    const locked = await original.call(this, input);
    reached();
    await released;
    return locked;
  });
  releaseHeldLockUser = release;
  return { paused, release };
}

function uploadAs(who: PhotoPerson, red: number) {
  return async () =>
    uploadPhoto({
      app: server.app,
      cookie: who.cookie,
      bytes: await picture({ width: 256, height: 256, red }),
    });
}

function removeAs(who: PhotoPerson) {
  return () => removePhoto({ app: server.app, cookie: who.cookie });
}

/** The key a reply's address names. */
function keyOf(reply: Reply): string {
  const { photoUrl } = reply.json() as { photoUrl: string };
  return photoUrl.slice(addressOf('').length);
}

describe('two uploads at the same moment', () => {
  it.each([
    ['the first', 0],
    ['the second', 1],
  ] as const)('%s to send takes the lock first: exactly one file stays, the saved one', async (_label, firstIndex) => {
    const who = await signedInPhotoPerson({ server });
    const uploads = [uploadAs(who, 10), uploadAs(who, 240)];
    const [first, second] = [uploads[firstIndex], uploads[1 - firstIndex]] as [
      () => Promise<Reply>,
      () => Promise<Reply>,
    ];

    const [firstReply, secondReply] = await heldFirst({ first, second });

    expect(firstReply.statusCode, firstReply.body).toBe(200);
    expect(secondReply.statusCode, secondReply.body).toBe(200);
    // The second read the first's key under the lock and deleted its file.
    const saved = await storedKey(who.id);
    expect(saved).toBe(keyOf(secondReply));
    expect(await filesOf({ server, id: who.id })).toEqual([saved]);
  });
});

describe('"Remover foto" racing an upload', () => {
  async function withPhoto(): Promise<PhotoPerson> {
    const who = await signedInPhotoPerson({ server });
    expect((await uploadAs(who, 120)()).statusCode).toBe(200);
    return who;
  }

  it('the upload first: no photo and no file', async () => {
    const who = await withPhoto();

    const [uploaded, removed] = await heldFirst({
      first: uploadAs(who, 30),
      second: removeAs(who),
    });

    expect(uploaded.statusCode, uploaded.body).toBe(200);
    expect(removed.json()).toEqual({ photoUrl: null });
    expect(await storedKey(who.id)).toBeNull();
    expect(await filesOf({ server, id: who.id })).toEqual([]);
  });

  it('the removal first: one photo, and its file', async () => {
    const who = await withPhoto();

    const [removed, uploaded] = await heldFirst({
      first: removeAs(who),
      second: uploadAs(who, 30),
    });

    expect(removed.json()).toEqual({ photoUrl: null });
    expect(uploaded.statusCode, uploaded.body).toBe(200);
    const saved = await storedKey(who.id);
    expect(saved).toBe(keyOf(uploaded));
    expect(await filesOf({ server, id: who.id })).toEqual([saved]);
  });
});

describe('the account deleted during an upload', () => {
  async function twoSessions() {
    const who = await signedInPhotoPerson({ server });
    const deleting = await signIn({ app: server.app, email: who.email });
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const deleteAccount = () =>
      requestDeletion({ app: server.app, ...who, cookie: deleting });
    return { who, deleteAccount };
  }

  it('the upload saves first: the deletion then empties the prefix', async () => {
    const { who, deleteAccount } = await twoSessions();

    const [uploaded, deleted] = await heldFirst({
      first: uploadAs(who, 30),
      second: deleteAccount,
    });

    expect(uploaded.statusCode, uploaded.body).toBe(200);
    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await storedKey(who.id)).toBeUndefined();
    expect(await filesOf({ server, id: who.id })).toEqual([]);
  });

  it('the deletion holds the User row, the upload waits on it: 401, nothing left, no deadlock', async () => {
    const { who, deleteAccount } = await twoSessions();
    // Held just after it locked the User row, its transaction still open.
    const locked = holdAfterLockUser();
    const deleting = deleteAccount();
    await locked.paused;
    const upload = uploadAs(who, 30)();
    await waitForLockWaiter();

    locked.release();
    const [deleted, uploaded] = await Promise.all([deleting, upload]);

    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(uploaded.statusCode, uploaded.body).toBe(401);
    expect(await storedKey(who.id)).toBeUndefined();
    expect(await filesOf({ server, id: who.id })).toEqual([]);
  });

  it('the deletion ends first, files cleared, while the file is written: the upload deletes it', async () => {
    const { who, deleteAccount } = await twoSessions();
    // Held as it starts writing, after its session was checked.
    const writing = pauseCall(InMemoryObjectStorage.prototype, 'put');
    const upload = uploadAs(who, 30)();
    await writing.paused;

    const deleted = await deleteAccount();
    expect(deleted.json()).toEqual({ kind: 'deleted' });
    writing.release();
    const uploaded = await upload;

    expect(uploaded.statusCode).toBe(401);
    expect(await storedKey(who.id)).toBeUndefined();
    expect(await filesOf({ server, id: who.id })).toEqual([]);
  });
});
