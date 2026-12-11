import { S3Client, type SQL } from 'bun';
import type { Side } from '@/baseline';
import { HOSTS } from '@/hosts';

/**
 * Each machine serves a side from its own bucket (`church-<host>-<side>`), but
 * only the machine that seeds the run's template uploads the seeded objects
 * (the Church logo). A machine that reuses the template copies every object the
 * database names and its bucket lacks from another machine's bucket of the same
 * side, so the images load everywhere.
 */

export interface SideStorage {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicUrl: string;
}

/** Where another machine's bucket of the same side serves `key`. */
export function sourceUrls({
  storage,
  side,
  key,
  hosts = HOSTS.map((host) => host.name),
}: {
  storage: SideStorage;
  side: Side;
  key: string;
  hosts?: string[];
}): string[] {
  const base = storage.publicUrl.slice(
    0,
    storage.publicUrl.length - storage.bucket.length,
  );
  return hosts
    .map((host) => `church-${host}-${side}`)
    .filter((bucket) => bucket !== storage.bucket)
    .map((bucket) => `${base}${bucket}/${key}`);
}

async function found(url: string): Promise<boolean> {
  const response = await fetch(url, {
    method: 'HEAD',
    signal: AbortSignal.timeout(10_000),
  });
  return response.ok;
}

/** Copies each logo object the database names into this side's bucket when missing. Returns the keys copied. */
export async function ensureSeededObjects({
  sql,
  storage,
  side,
}: {
  sql: SQL;
  storage: SideStorage;
  side: Side;
}): Promise<string[]> {
  const rows: { key: string }[] =
    await sql`select logo_key as key from church where logo_key is not null`;
  const client = new S3Client({
    endpoint: storage.endpoint,
    bucket: storage.bucket,
    accessKeyId: storage.accessKeyId,
    secretAccessKey: storage.secretAccessKey,
  });
  const copied: string[] = [];
  for (const { key } of rows) {
    if (await found(`${storage.publicUrl}/${key}`)) continue;
    let copiedKey = false;
    for (const url of sourceUrls({ storage, side, key })) {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) continue;
      await client.write(key, await response.arrayBuffer(), {
        type: response.headers.get('content-type') ?? 'image/png',
      });
      copiedKey = true;
      break;
    }
    if (!copiedKey) throw new Error(`no machine's ${side} bucket has ${key}`);
    copied.push(key);
  }
  return copied;
}
