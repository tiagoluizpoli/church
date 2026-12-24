import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { describe, expect, test } from 'bun:test';
import {
  compareScreens,
  type FontFetch,
  fontResponse,
  GOOGLE_FONTS,
  openPage,
} from '@/capture';

const css: FontFetch = {
  ok: true,
  contentType: 'text/css; charset=utf-8',
  body: Buffer.from('@font-face{}'),
};
const url = 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible';

describe('Google Fonts cache', () => {
  test('routes only the Google Fonts hosts', () => {
    expect(GOOGLE_FONTS.test(url)).toBe(true);
    expect(GOOGLE_FONTS.test('https://fonts.gstatic.com/s/a.woff2')).toBe(true);
    expect(GOOGLE_FONTS.test('http://church-baseline.localhost:1/app')).toBe(
      false,
    );
  });

  test('fetches once, retrying a failure, then serves the same bytes', async () => {
    const cache = mkdtempSync(path.join(tmpdir(), 'fonts-'));
    let calls = 0;
    const get = async () => {
      calls += 1;
      if (calls === 1) throw new Error('offline');
      if (calls === 2) return { ...css, ok: false };
      return css;
    };

    const first = await fontResponse({ url, get, cache });
    const second = await fontResponse({ url, get, cache });

    expect(calls).toBe(3);
    expect(first.body.toString()).toBe('@font-face{}');
    expect(second).toEqual(first);
    expect(second.contentType).toBe('text/css; charset=utf-8');
  });

  test('fails after three failed fetches and caches nothing', async () => {
    const cache = mkdtempSync(path.join(tmpdir(), 'fonts-'));
    let calls = 0;
    const down = async () => {
      calls += 1;
      return { ...css, ok: false };
    };
    await expect(fontResponse({ url, get: down, cache })).rejects.toThrow(
      'font fetch failed',
    );
    await fontResponse({ url, get: async () => css, cache });
    expect(calls).toBe(3);
  });
});

describe('openPage', () => {
  test('waits for the DOM, not load, then settles', async () => {
    const calls: string[] = [];
    let waitUntil: string | undefined;
    const page = {
      goto: async (_url: string, options?: { waitUntil?: string }) => {
        calls.push('goto');
        waitUntil = options?.waitUntil;
        return null;
      },
      waitForLoadState: async (state?: string) => {
        calls.push(`state:${state}`);
      },
      evaluate: async () => undefined,
      waitForFunction: async () => {
        calls.push('busy');
        return undefined;
      },
    };

    await openPage(page as never, 'http://side.localhost/igreja');

    expect(waitUntil).toBe('domcontentloaded');
    expect(calls).toEqual(['goto', 'state:networkidle', 'busy']);
  });
});

/** A plain grey RGB PNG of the given size. */
function png(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header.set([8, 2], 8);
  const row = Buffer.alloc(1 + width * 3, 128);
  row[0] = 0;
  const rows = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

describe('compareScreens', () => {
  test('two sizes are a difference with a diff of the larger size', () => {
    for (const [before, after] of [
      [png(20, 10), png(20, 14)],
      [png(24, 10), png(20, 10)],
    ] as const) {
      const comparison = compareScreens(before, after);
      expect(comparison.same).toBe(false);
      expect(comparison.message).toContain('Expected an image');
      expect(comparison.diff?.readUInt32BE(16)).toBe(
        Math.max(before.readUInt32BE(16), after.readUInt32BE(16)),
      );
      expect(comparison.diff?.readUInt32BE(20)).toBe(
        Math.max(before.readUInt32BE(20), after.readUInt32BE(20)),
      );
    }
  });
});
