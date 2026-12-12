import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'bun:test';
import {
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
