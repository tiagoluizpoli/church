import { randomUUID } from 'node:crypto';
import { user } from '@church/db';
import { env } from '@church/env/server';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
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
import { accountPhotoKey } from '@/modules/core/domain/account-photo';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { churchLogoKey } from '@/modules/core/domain/church-logo';
import { DrizzleAccountPhotoRepository } from '@/modules/core/infrastructure/repositories/drizzle-account-photo.repository';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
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
  readPhoto,
  removePhoto,
  signedInPhotoPerson,
  storedKey,
  uploadPhoto,
} from '@/tests/test-support/account-photo';

/**
 * The Account photo over HTTP (spec #1773, Testing Decisions): the
 * production composition root on a real PostgreSQL, real sessions and the
 * in-memory storage, looked at as anyone could then read it.
 */

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const FIVE_MB = 5 * 1024 * 1024;
const UPLOADS_AN_HOUR = 10;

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

afterEach(() => {
  vi.restoreAllMocks();
});

function person(): Promise<PhotoPerson> {
  return signedInPhotoPerson({ server });
}

interface UploadAsInput {
  who: PhotoPerson;
  bytes: Uint8Array;
}

function uploadAs({ who, bytes }: UploadAsInput) {
  return uploadPhoto({ app: server.app, cookie: who.cookie, bytes });
}

/** The one stored file of the User, with how it was stored. */
async function onlyPhoto(who: PhotoPerson) {
  const files = await filesOf({ server, id: who.id });
  expect(files).toHaveLength(1);
  const [key] = files as [string];
  const object = server.storage.objects.get(key);
  if (!object) throw new Error(`no object at ${key}`);
  return { key, ...object };
}

describe('upload', () => {
  it.each([
    'png',
    'jpeg',
    'webp',
  ] as const)('stores a %s as one WebP of at most 256 px, under a random key of the User', async (format) => {
    const who = await person();
    const bytes = await picture({ width: 512, height: 512, format });

    const response = await uploadAs({ who, bytes });

    expect(response.statusCode, response.body).toBe(200);
    const stored = await onlyPhoto(who);
    expect(stored.key).toMatch(
      new RegExp(`^public/users/${who.id}/photo/${UUID}\\.webp$`),
    );
    expect(stored.contentType).toBe('image/webp');
    expect(stored.cacheControl).toBe('private, max-age=86400');
    const {
      format: storedFormat,
      width,
      height,
    } = await sharp(stored.body).metadata();
    expect({ storedFormat, width, height }).toEqual({
      storedFormat: 'webp',
      width: 256,
      height: 256,
    });
    expect(await storedKey(who.id)).toBe(stored.key);
    expect(response.json()).toEqual({ photoUrl: addressOf(stored.key) });
  });

  it('accepts a 2048 px square, under the pixel limit', async () => {
    const who = await person();

    const response = await uploadAs({
      who,
      bytes: await picture({ width: 2048, height: 2048 }),
    });

    expect(response.statusCode, response.body).toBe(200);
    const { width } = await sharp((await onlyPhoto(who)).body).metadata();
    expect(width).toBe(256);
  });

  it('keeps a picture smaller than 256 px at its size', async () => {
    const who = await person();

    await uploadAs({ who, bytes: await picture({ width: 200, height: 200 }) });

    const { width } = await sharp((await onlyPhoto(who)).body).metadata();
    expect(width).toBe(200);
  });

  it('stores no metadata, the camera and its place included', async () => {
    const who = await person();
    const bytes = await sharp(await picture({ width: 300, height: 300 }))
      .jpeg()
      .withMetadata({
        exif: { IFD0: { Make: 'Phone', Copyright: 'Rafaela Nunes' } },
      })
      .toBuffer();
    expect((await sharp(bytes).metadata()).exif).toBeDefined();

    await uploadAs({ who, bytes });

    const stored = await sharp((await onlyPhoto(who)).body).metadata();
    expect(stored.exif).toBeUndefined();
    expect(stored.icc).toBeUndefined();
    expect(stored.xmp).toBeUndefined();
  });
});

describe('refusals: nothing stored, nothing saved', () => {
  it.each([
    [
      'a file over 5 MB',
      async () => {
        const png = await picture({ width: 256, height: 256 });
        return Buffer.concat([png, Buffer.alloc(FIVE_MB + 1 - png.length)]);
      },
      413,
      'ACCOUNT_PHOTO_TOO_LARGE',
      'A foto passa de 5 MB. Escolha um arquivo menor.',
    ],
    [
      'a small file that unpacks past 4096 x 4096 px',
      () => picture({ width: 4097, height: 4097 }),
      413,
      'ACCOUNT_PHOTO_TOO_LARGE',
      'A foto passa de 5 MB. Escolha um arquivo menor.',
    ],
    [
      'text named photo.png',
      async () => Buffer.from('not a picture, whatever its name'),
      415,
      'ACCOUNT_PHOTO_UNSUPPORTED_TYPE',
      'Formato não aceito. Escolha uma imagem PNG, JPEG ou WebP.',
    ],
    [
      'a PNG header with no image behind it',
      async () => Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      415,
      'ACCOUNT_PHOTO_UNSUPPORTED_TYPE',
      'Formato não aceito. Escolha uma imagem PNG, JPEG ou WebP.',
    ],
    [
      'a picture that is not square',
      () => picture({ width: 300, height: 200 }),
      422,
      'ACCOUNT_PHOTO_NOT_SQUARE',
      'A foto precisa ser quadrada. Recorte antes de salvar.',
    ],
    [
      'a picture under 128 px',
      () => picture({ width: 100, height: 100 }),
      422,
      'ACCOUNT_PHOTO_TOO_SMALL',
      'A foto é pequena demais: ela precisa ter pelo menos 128 × 128 px.',
    ],
  ])('refuses %s', async (_label, build, status, error, message) => {
    const who = await person();
    await uploadAs({ who, bytes: await picture({ width: 256, height: 256 }) });
    const before = await onlyPhoto(who);

    const response = await uploadAs({ who, bytes: await build() });

    expect(response.statusCode).toBe(status);
    expect(response.json()).toEqual({ error, message });
    expect(await filesOf({ server, id: who.id })).toEqual([before.key]);
    expect(await storedKey(who.id)).toBe(before.key);
  });

  it('refuses a form with no file', async () => {
    const who = await person();

    const response = await server.app.inject({
      method: 'PUT',
      url: '/api/v1/account/photo',
      headers: {
        cookie: who.cookie,
        origin: env.CORS_ORIGIN,
        'content-type': 'application/json',
      },
      payload: {},
    });

    expect(response.statusCode).toBe(415);
    expect(await filesOf({ server, id: who.id })).toEqual([]);
    expect(await storedKey(who.id)).toBeNull();
  });
});

describe('the one-file form', () => {
  it.each([
    ['a file under another name', { field: 'photo' }],
    ['a text part before the file', { textBefore: 'x'.repeat(1024) }],
  ])('refuses %s and keeps the current photo', async (_label, form) => {
    const who = await person();
    await uploadAs({ who, bytes: await picture({ width: 256, height: 256 }) });
    const before = await onlyPhoto(who);

    const response = await uploadPhoto({
      app: server.app,
      cookie: who.cookie,
      bytes: await picture({ width: 256, height: 256, red: 20 }),
      ...form,
    });

    expect(response.statusCode).toBe(415);
    expect(response.json()).toMatchObject({
      error: 'ACCOUNT_PHOTO_UNSUPPORTED_TYPE',
    });
    expect(await filesOf({ server, id: who.id })).toEqual([before.key]);
    expect(await storedKey(who.id)).toBe(before.key);
  });
});

describe('replace, remove and read', () => {
  it('reads none before a photo is set', async () => {
    const who = await person();

    const response = await readPhoto({ app: server.app, cookie: who.cookie });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ photoUrl: null });
  });

  it('deletes the old file after a replace, and reads the new one', async () => {
    const who = await person();
    await uploadAs({ who, bytes: await picture({ width: 256, height: 256 }) });
    const old = await onlyPhoto(who);

    await uploadAs({
      who,
      bytes: await picture({ width: 256, height: 256, red: 20 }),
    });

    const current = await onlyPhoto(who);
    expect(current.key).not.toBe(old.key);
    expect(await storedKey(who.id)).toBe(current.key);
    const read = await readPhoto({ app: server.app, cookie: who.cookie });
    expect(read.json()).toEqual({ photoUrl: addressOf(current.key) });
  });

  it('keeps a photo when the same picture is chosen again', async () => {
    const who = await person();
    const bytes = await picture({ width: 256, height: 256 });
    await uploadAs({ who, bytes });
    const first = await onlyPhoto(who);

    const again = await uploadAs({ who, bytes });

    expect(again.statusCode, again.body).toBe(200);
    const current = await onlyPhoto(who);
    expect(current.key).not.toBe(first.key);
    expect(await storedKey(who.id)).toBe(current.key);
    expect(again.json()).toEqual({ photoUrl: addressOf(current.key) });
  });

  it('removes the key and the file; the read answers none', async () => {
    const who = await person();
    await uploadAs({ who, bytes: await picture({ width: 256, height: 256 }) });

    const removed = await removePhoto({ app: server.app, cookie: who.cookie });

    expect(removed.statusCode, removed.body).toBe(200);
    expect(removed.json()).toEqual({ photoUrl: null });
    expect(await filesOf({ server, id: who.id })).toEqual([]);
    expect(await storedKey(who.id)).toBeNull();
    const read = await readPhoto({ app: server.app, cookie: who.cookie });
    expect(read.json()).toEqual({ photoUrl: null });
  });

  it('removes nothing when there is no photo', async () => {
    const who = await person();

    const removed = await removePhoto({ app: server.app, cookie: who.cookie });

    expect(removed.statusCode, removed.body).toBe(200);
    expect(removed.json()).toEqual({ photoUrl: null });
  });

  // `update-user` once took any text into `image`: never shown, never deleted.
  it.each([
    ['an outside address', () => 'https://tracker.test/me.png'],
    [
      "a Church logo's key",
      () =>
        churchLogoKey({
          churchId: ChurchId.from(randomUUID()),
          sha256: 'a'.repeat(64),
        }),
    ],
    [
      "another User's photo key",
      () =>
        accountPhotoKey({
          userId: UserId.from(randomUUID()),
          photoId: randomUUID(),
        }),
    ],
  ])('neither shows nor deletes %s found in image', async (_label, value) => {
    const who = await person();
    const foreign = value();
    await db.update(user).set({ image: foreign }).where(eq(user.id, who.id));
    await server.storage.put({
      key: foreign,
      body: new Uint8Array([1]),
      contentType: 'image/png',
      cacheControl: 'public',
    });

    const read = await readPhoto({ app: server.app, cookie: who.cookie });
    await uploadAs({ who, bytes: await picture({ width: 256, height: 256 }) });

    expect(read.json()).toEqual({ photoUrl: null });
    expect(server.storage.objects.has(foreign)).toBe(true);
    expect(await storedKey(who.id)).toBe((await onlyPhoto(who)).key);
  });
});

describe('the save step', () => {
  it('deletes the file just written when the save fails, and keeps the photo', async () => {
    const who = await person();
    await uploadAs({ who, bytes: await picture({ width: 256, height: 256 }) });
    const before = await onlyPhoto(who);
    vi.spyOn(
      DrizzleAccountPhotoRepository.prototype,
      'saveKey',
    ).mockRejectedValueOnce(new Error('database down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await uploadAs({
      who,
      bytes: await picture({ width: 256, height: 256, red: 20 }),
    });

    expect(response.statusCode).toBe(500);
    expect(await filesOf({ server, id: who.id })).toEqual([before.key]);
    expect(await storedKey(who.id)).toBe(before.key);
  });

  /** The save commits, then its reply is lost, as when the connection drops. */
  function loseTheCommitReply() {
    const run = DrizzleUnitOfWork.prototype.run;
    vi.spyOn(DrizzleUnitOfWork.prototype, 'run').mockImplementationOnce(
      async function (this: DrizzleUnitOfWork, work) {
        await run.call(this, work);
        throw new Error('connection lost');
      },
    );
  }

  it('answers as saved when the save committed but its reply was lost', async () => {
    const who = await person();
    await uploadAs({ who, bytes: await picture({ width: 256, height: 256 }) });
    loseTheCommitReply();

    const response = await uploadAs({
      who,
      bytes: await picture({ width: 256, height: 256, red: 20 }),
    });

    expect(response.statusCode, response.body).toBe(200);
    const saved = await storedKey(who.id);
    expect(response.json()).toEqual({ photoUrl: addressOf(saved ?? '') });
    // The new file stays, the old one goes.
    expect(await filesOf({ server, id: who.id })).toEqual([saved]);
  });

  it('removes the photo when the removal committed but its reply was lost', async () => {
    const who = await person();
    await uploadAs({ who, bytes: await picture({ width: 256, height: 256 }) });
    loseTheCommitReply();

    const response = await removePhoto({ app: server.app, cookie: who.cookie });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ photoUrl: null });
    expect(await storedKey(who.id)).toBeNull();
    expect(await filesOf({ server, id: who.id })).toEqual([]);
  });

  it('deletes the file a lost-reply save replaced when a newer save came first', async () => {
    const who = await person();
    await uploadAs({ who, bytes: await picture({ width: 256, height: 256 }) });
    loseTheCommitReply();
    const findKey = DrizzleAccountPhotoRepository.prototype.findKey;
    vi.spyOn(
      DrizzleAccountPhotoRepository.prototype,
      'findKey',
    ).mockImplementationOnce(async function (
      this: DrizzleAccountPhotoRepository,
      input,
    ) {
      // Another upload saves before this one reads its outcome again.
      await uploadAs({
        who,
        bytes: await picture({ width: 256, height: 256, red: 90 }),
      });
      return findKey.call(this, input);
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await uploadAs({
      who,
      bytes: await picture({ width: 256, height: 256, red: 20 }),
    });

    expect(response.statusCode).toBe(500);
    // Only the newer save's file is left: neither the first photo nor the lost one.
    expect(await filesOf({ server, id: who.id })).toEqual([
      await storedKey(who.id),
    ]);
  });

  it('keeps both files and reports them when the save outcome cannot be read', async () => {
    const who = await person();
    await uploadAs({ who, bytes: await picture({ width: 256, height: 256 }) });
    const old = await onlyPhoto(who);
    loseTheCommitReply();
    vi.spyOn(
      DrizzleAccountPhotoRepository.prototype,
      'findKey',
    ).mockRejectedValueOnce(new Error('database down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const response = await uploadAs({
      who,
      bytes: await picture({ width: 256, height: 256, red: 20 }),
    });

    expect(response.statusCode).toBe(500);
    const saved = await storedKey(who.id);
    expect((await filesOf({ server, id: who.id })).sort()).toEqual(
      [old.key, saved].sort(),
    );
    expect(warn).toHaveBeenCalledWith(
      '[AccountPhoto] photo file left in storage',
      JSON.stringify({
        userId: who.id,
        after: 'save-unknown',
        errorName: 'Error',
      }),
    );
  });

  it('deletes a file storage kept though it answered with a failure', async () => {
    const who = await person();
    await uploadAs({ who, bytes: await picture({ width: 256, height: 256 }) });
    const before = await onlyPhoto(who);
    const put = server.storage.put.bind(server.storage);
    vi.spyOn(server.storage, 'put').mockImplementationOnce(async (input) => {
      await put(input);
      throw new Error('reply lost');
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await uploadAs({
      who,
      bytes: await picture({ width: 256, height: 256, red: 20 }),
    });

    expect(response.statusCode).toBe(500);
    expect(await filesOf({ server, id: who.id })).toEqual([before.key]);
    expect(await storedKey(who.id)).toBe(before.key);
  });

  it('reports a file storage may hold when its removal after a failed write fails too', async () => {
    const who = await person();
    vi.spyOn(server.storage, 'put').mockRejectedValueOnce(
      new Error('reply lost'),
    );
    vi.spyOn(server.storage, 'delete').mockRejectedValueOnce(
      new Error('storage down'),
    );
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const response = await uploadAs({
      who,
      bytes: await picture({ width: 256, height: 256 }),
    });

    expect(response.statusCode).toBe(500);
    expect(await storedKey(who.id)).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      '[AccountPhoto] photo file left in storage',
      JSON.stringify({
        userId: who.id,
        after: 'put-failed',
        errorName: 'Error',
      }),
    );
  });

  it('reports a file it could not delete, and the save stands', async () => {
    const who = await person();
    await uploadAs({ who, bytes: await picture({ width: 256, height: 256 }) });
    const old = await onlyPhoto(who);
    vi.spyOn(server.storage, 'delete').mockRejectedValueOnce(
      new Error('storage down'),
    );
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const response = await uploadAs({
      who,
      bytes: await picture({ width: 256, height: 256, red: 20 }),
    });

    expect(response.statusCode, response.body).toBe(200);
    const saved = await storedKey(who.id);
    expect(saved).not.toBe(old.key);
    expect(response.json()).toEqual({ photoUrl: addressOf(saved ?? '') });
    expect((await filesOf({ server, id: who.id })).sort()).toEqual(
      [old.key, saved].sort(),
    );
    expect(warn).toHaveBeenCalledWith(
      '[AccountPhoto] photo file left in storage',
      JSON.stringify({ userId: who.id, after: 'replaced', errorName: 'Error' }),
    );
  });
});

describe('the upload limit', () => {
  it('answers the 11th upload in an hour with 429; removing still works; another User is unaffected', async () => {
    const who = await person();
    const other = await person();
    const bytes = await picture({ width: 128, height: 128 });
    for (let i = 0; i < UPLOADS_AN_HOUR; i++) {
      expect((await uploadAs({ who, bytes })).statusCode).toBe(200);
    }
    const kept = await onlyPhoto(who);

    const eleventh = await uploadAs({ who, bytes });

    expect(eleventh.statusCode).toBe(429);
    expect(eleventh.json()).toMatchObject({ error: 'RATE_LIMITED' });
    expect(await filesOf({ server, id: who.id })).toEqual([kept.key]);
    const removed = await removePhoto({ app: server.app, cookie: who.cookie });
    expect(removed.statusCode, removed.body).toBe(200);
    expect(await filesOf({ server, id: who.id })).toEqual([]);
    expect((await uploadAs({ who: other, bytes })).statusCode).toBe(200);
  });
});

describe('deleted with the account', () => {
  /** A User whose ID starts with the person's: the prefix's slash keeps them apart. */
  async function neighbourWithPhoto(who: PhotoPerson) {
    const neighbour = await signedInPhotoPerson({ server, id: `${who.id}0` });
    await uploadAs({
      who: neighbour,
      bytes: await picture({ width: 256, height: 256, red: 90 }),
    });
    return (await onlyPhoto(neighbour)).key;
  }

  it("empties the person's prefix, a stray file included; another User's photo stays", async () => {
    const who = await person();
    await uploadAs({ who, bytes: await picture({ width: 256, height: 256 }) });
    // A file an earlier failed removal left, with nothing pointing at it.
    const stray = accountPhotoKey({
      userId: UserId.from(who.id),
      photoId: randomUUID(),
    });
    await server.storage.put({
      key: stray,
      body: new Uint8Array([1]),
      contentType: 'image/webp',
      cacheControl: 'private, max-age=86400',
    });
    const neighbourPhoto = await neighbourWithPhoto(who);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);

    const deleted = await requestDeletion({ app: server.app, ...who });

    expect(deleted.statusCode, deleted.body).toBe(200);
    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await filesOf({ server, id: who.id })).toEqual([]);
    expect([...server.storage.objects.keys()]).toEqual([neighbourPhoto]);
  });

  it('reports photo files a failed removal left, and the deletion stands', async () => {
    const who = await person();
    await uploadAs({ who, bytes: await picture({ width: 256, height: 256 }) });
    const photo = await onlyPhoto(who);
    vi.spyOn(server.storage, 'list').mockRejectedValueOnce(
      new Error('storage down'),
    );
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const deleted = await requestDeletion({ app: server.app, ...who });

    expect(deleted.statusCode, deleted.body).toBe(200);
    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await storedKey(who.id)).toBeUndefined();
    expect(await filesOf({ server, id: who.id })).toEqual([photo.key]);
    expect(warn).toHaveBeenCalledWith(
      '[AccountDeletion] photo files left in storage',
      JSON.stringify({ userId: who.id, errorName: 'Error' }),
    );
  });

  it('answers an upload from a session the deletion ended with 401', async () => {
    const who = await person();
    const otherSession = await signIn({ app: server.app, email: who.email });
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    await requestDeletion({ app: server.app, ...who });

    const response = await uploadPhoto({
      app: server.app,
      cookie: otherSession,
      bytes: await picture({ width: 256, height: 256 }),
    });

    expect(response.statusCode).toBe(401);
    expect(await filesOf({ server, id: who.id })).toEqual([]);
  });
});
