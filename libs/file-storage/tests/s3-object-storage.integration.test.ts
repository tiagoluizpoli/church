import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { S3ObjectStorage } from '@/s3-object-storage';

/** A storage value Varlock loaded from `.env.schema`. */
function setting(name: string, fallback?: string): string {
  const value = process.env[name] || fallback;
  if (!value) throw new Error(`${name} is not set (.env.schema)`);
  return value;
}

/**
 * Object-storage adapter contract against the local RustFS: the
 * worktree bucket `db:bootstrap` created, with anonymous read on `public/*`.
 */
const storage = new S3ObjectStorage({
  endpoint: setting('S3_ENDPOINT'),
  // The server's env contract defaults the region the same way.
  region: setting('S3_REGION', 'us-east-1'),
  bucket: setting('S3_BUCKET'),
  accessKeyId: setting('S3_ACCESS_KEY_ID'),
  secretAccessKey: setting('S3_SECRET_ACCESS_KEY'),
  publicUrl: setting('STORAGE_PUBLIC_URL'),
});

const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
const cacheControl = 'public, max-age=31536000, immutable';

function uniqueKey(prefix: string): string {
  return `${prefix}/object-storage-contract/${randomUUID()}.png`;
}

describe('S3 object storage', () => {
  it('serves a public/ object anonymously with its content type and cache control', async () => {
    const key = uniqueKey('public');
    await storage.put({
      key,
      body: bytes,
      contentType: 'image/png',
      cacheControl,
    });

    const response = await fetch(storage.publicUrl({ key }));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('cache-control')).toBe(cacheControl);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    await storage.delete({ key });
  });

  it('refuses an object outside public/ to an anonymous reader', async () => {
    const key = uniqueKey('private');
    await storage.put({
      key,
      body: bytes,
      contentType: 'image/png',
      cacheControl,
    });

    const response = await fetch(storage.publicUrl({ key }));

    expect(response.status).toBe(403);
    await storage.delete({ key });
  });

  it('deletes an object so it is no longer served', async () => {
    const key = uniqueKey('public');
    await storage.put({
      key,
      body: bytes,
      contentType: 'image/png',
      cacheControl,
    });

    await storage.delete({ key });

    expect((await fetch(storage.publicUrl({ key }))).status).toBe(404);
  });

  it('tells whether an object is stored', async () => {
    const key = uniqueKey('public');
    await storage.put({
      key,
      body: bytes,
      contentType: 'image/png',
      cacheControl,
    });

    expect(await storage.exists({ key })).toBe(true);
    await storage.delete({ key });
    expect(await storage.exists({ key })).toBe(false);
  });

  it('reads back the bytes of a private object, and null for a missing key', async () => {
    const key = uniqueKey('private');
    await storage.put({
      key,
      body: bytes,
      contentType: 'image/png',
      cacheControl,
    });

    expect(await storage.get({ key })).toEqual(bytes);
    await storage.delete({ key });
    expect(await storage.get({ key })).toBeNull();
  });

  it('lists the keys under a prefix, in key order, and none beside it', async () => {
    const folder = `public/object-storage-contract/${randomUUID()}`;
    const keys = [`${folder}/logo/b.png`, `${folder}/logo/a.png`];
    const beside = [`${folder}/logo-other/c.png`, `${folder}/other/logo/d.png`];
    const stored = [...keys, ...beside];
    // At once: four round trips one after another outlast the test's 5 s.
    await Promise.all(
      stored.map((key) =>
        storage.put({
          key,
          body: bytes,
          contentType: 'image/png',
          cacheControl,
        }),
      ),
    );

    const listed = await storage.list({ prefix: `${folder}/logo/` });

    expect(listed).toEqual([`${folder}/logo/a.png`, `${folder}/logo/b.png`]);
    await Promise.all(stored.map((key) => storage.delete({ key })));
    expect(await storage.list({ prefix: `${folder}/` })).toEqual([]);
  });

  it('builds the public URL from the configured base and the key', () => {
    const configured = new S3ObjectStorage({
      endpoint: 'http://127.0.0.1:9000',
      region: 'us-east-1',
      bucket: 'church-production',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
      publicUrl: 'https://storage.lunalabs.com.br/church-production/',
    });

    expect(
      configured.publicUrl({ key: 'public/churches/c1/logo/abc.png' }),
    ).toBe(
      'https://storage.lunalabs.com.br/church-production/public/churches/c1/logo/abc.png',
    );
  });
});
