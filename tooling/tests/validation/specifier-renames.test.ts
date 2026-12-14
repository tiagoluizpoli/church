import { describe, expect, it } from 'bun:test';
import {
  followRenames,
  isSpecifierRenameOnly,
  withoutSpecifierRenames,
} from '../../validation/specifier-renames';

const BEFORE = `import { z } from 'zod';
import { today } from '@church/time';
import type { Entity } from '@church/building-blocks';

vi.mock('@church/time/now', () => ({ now: () => 1 }));

export const value = today({ instant, timeZone });
`;

describe('isSpecifierRenameOnly', () => {
  it('passes a diff whose only change is renamed module specifiers', () => {
    const after = BEFORE.replaceAll('@church/time', '@lunalabs/time').replace(
      '@church/building-blocks',
      '@lunalabs/building-blocks',
    );

    expect(isSpecifierRenameOnly({ before: BEFORE, after })).toBe(true);
  });

  it('passes the renamed imports reordered and rewrapped by the formatter', () => {
    const after = `import type {
  Entity,
} from '@lunalabs/building-blocks';
import { today } from '@lunalabs/time';
import { z } from 'zod';

vi.mock('@lunalabs/time/now', () => ({ now: () => 1 }));

export const value = today({ instant, timeZone });
`;

    expect(isSpecifierRenameOnly({ before: BEFORE, after })).toBe(true);
  });

  it('fails a rename that comes with another edit', () => {
    const after = BEFORE.replace('@church/time', '@lunalabs/time').replace(
      'today({ instant, timeZone })',
      'today({ instant, timeZone: zone })',
    );

    expect(isSpecifierRenameOnly({ before: BEFORE, after })).toBe(false);
  });

  it('fails a rename that also imports another name', () => {
    const after = BEFORE.replace(
      "import { today } from '@church/time';",
      "import { today, now } from '@lunalabs/time';",
    );

    expect(isSpecifierRenameOnly({ before: BEFORE, after })).toBe(false);
  });

  it('fails reordered code that is not an import', () => {
    const before = `${BEFORE}export const other = 1;\n`;
    const after = BEFORE.replace(
      'export const value',
      'export const other = 1;\nexport const value',
    );

    expect(isSpecifierRenameOnly({ before, after })).toBe(false);
  });
});

const RENAMES = new Map([
  [
    'libs/time/tests/http-date.test.ts',
    'packages/time/tests/http-date.test.ts',
  ],
]);

describe('withoutSpecifierRenames', () => {
  it('drops only the paths changed by specifier renames', () => {
    expect(
      withoutSpecifierRenames({
        touched: new Set([
          'libs/time/tests/http-date.test.ts',
          'apps/web/src/a.ts',
        ]),
        renames: RENAMES,
      }),
    ).toEqual(new Set(['apps/web/src/a.ts']));
  });
});

describe('followRenames', () => {
  it('keys a moved entry by its new path, keeping the old one', () => {
    expect(
      followRenames({
        baseline: {
          'packages/time/tests/http-date.test.ts': 2,
          'apps/web/src/a.ts': 3,
        },
        renames: RENAMES,
      }),
    ).toEqual({
      'packages/time/tests/http-date.test.ts': 2,
      'apps/web/src/a.ts': 3,
      'libs/time/tests/http-date.test.ts': 2,
    });
  });

  it('adds nothing for a moved file the baseline never listed', () => {
    expect(
      followRenames({ baseline: { 'apps/web/src/a.ts': 3 }, renames: RENAMES }),
    ).toEqual({ 'apps/web/src/a.ts': 3 });
  });
});
