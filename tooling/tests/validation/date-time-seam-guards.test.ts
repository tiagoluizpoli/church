import { describe, expect, it } from 'bun:test';
import { getDateTimeSeamGuardFailures } from '../../validation/date-time-seam-guards';
import { readApplicationSourceFiles } from '../../validation/source-files';

describe('date-time seam CI guards', () => {
  it('rejects suppressions of either seam rule', () => {
    expect(
      getDateTimeSeamGuardFailures({
        files: [
          {
            path: 'libs/building-blocks/src/example.ts',
            source: '// biome-ignore plugin: bypass the GritQL rule\n',
          },
          {
            path: 'apps/server/tests/example.test.ts',
            source:
              '// biome-ignore lint/style/noRestrictedImports: bypass the import rule\n',
          },
        ],
      }),
    ).toEqual([
      'libs/building-blocks/src/example.ts: biome-ignore suppresses a date-time seam rule',
      'apps/server/tests/example.test.ts: biome-ignore suppresses a date-time seam rule',
    ]);
  });

  it.each([
    'biome-ignore lint/plugin',
    'biome-ignore lint/plugin/date-time-seam',
    'biome-ignore lint/style',
    'biome-ignore lint',
    'biome-ignore-all lint/plugin',
    'biome-ignore-all lint',
    'biome-ignore-start lint/style',
    'biome-ignore-end lint/style',
    'biome-ignore lint/suspicious/noDebugger lint/plugin',
  ])('rejects `%s`, which Biome obeys', (comment) => {
    expect(
      getDateTimeSeamGuardFailures({
        files: [
          { path: 'apps/server/src/example.ts', source: `// ${comment}: x\n` },
        ],
      }),
    ).toEqual([
      'apps/server/src/example.ts: biome-ignore suppresses a date-time seam rule',
    ]);
  });

  it.each([
    'biome-ignore lint/style/useNamingConvention',
    'biome-ignore-all lint/style/useNamingConvention',
    'biome-ignore lint/plugin/no-whole-config',
    'biome-ignore lint/suspicious/noExplicitAny',
  ])('allows `%s`, a comment for another single rule', (comment) => {
    expect(
      getDateTimeSeamGuardFailures({
        files: [
          {
            path: 'apps/server/src/example.ts',
            source: `// ${comment}: lint plugin\n`,
          },
        ],
      }),
    ).toEqual([]);
  });

  it('rejects date-fns locale format tokens in every non-seam source file', () => {
    expect(
      getDateTimeSeamGuardFailures({
        files: [
          {
            path: 'apps/web/tests/example.test.ts',
            source:
              "format(value, 'PP'); formatInTimeZone(value, zone, 'p');\n",
          },
        ],
      }),
    ).toEqual([
      "apps/web/tests/example.test.ts: date-fns locale token 'PP' is forbidden",
      "apps/web/tests/example.test.ts: date-fns locale token 'p' is forbidden",
    ]);
  });

  it('exempts only the time seam and ignores unrelated suppressions', () => {
    expect(
      getDateTimeSeamGuardFailures({
        files: [
          {
            path: 'apps/web/src/example.test.tsx',
            source: "expect(element.tagName).toBe('P');\n",
          },
          {
            path: 'libs/time/src/display.ts',
            source: "format(value, 'PP');\n",
          },
          {
            path: 'apps/server/src/example.ts',
            source:
              '// biome-ignore lint/suspicious/noExplicitAny: justified\n',
          },
        ],
      }),
    ).toEqual([]);
  });

  it('keeps the repository source free of date-time seam bypasses', () => {
    expect(
      getDateTimeSeamGuardFailures({ files: readApplicationSourceFiles() }),
    ).toEqual([]);
  });
});
