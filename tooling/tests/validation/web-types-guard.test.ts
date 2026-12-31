import { describe, expect, it } from 'bun:test';
import {
  BASELINE_PATH,
  checkWebTypes,
  countWebTypes,
} from '../../validation/web-types-guard';

const OLD = 'apps/web/src/features/a/old.tsx';
const NEW = 'apps/web/src/features/a/new.tsx';

const check = ({
  counts,
  baseline = {},
  baseBaseline = baseline,
  touched = [],
}: {
  counts: Record<string, number>;
  baseline?: Record<string, number>;
  baseBaseline?: Record<string, number> | null;
  touched?: string[];
}) =>
  checkWebTypes({
    counts: new Map(Object.entries(counts)),
    baseline,
    baseBaseline,
    touched: new Set(touched),
  });

describe('countWebTypes', () => {
  it('counts every interface and type in web source, skipping exempt files', () => {
    const two = 'interface A { a: string }\ntype B = string;\n';
    const counts = countWebTypes({
      files: [
        { path: NEW, source: two },
        { path: 'apps/web/src/features/a/new.types.ts', source: two },
        { path: 'apps/web/src/routeTree.gen.ts', source: two },
        { path: 'apps/web/src/infrastructure/api/church.ts', source: two },
        { path: 'apps/server/src/modules/core/application/x.ts', source: two },
      ],
    });

    expect([...counts]).toEqual([[NEW, 2]]);
  });
});

describe('checkWebTypes', () => {
  it('passes one type in a file, and an untouched baselined file at its count', () => {
    expect(
      check({ counts: { [NEW]: 1, [OLD]: 3 }, baseline: { [OLD]: 3 } }),
    ).toEqual([]);
  });

  it('fails a file outside the baseline with several types', () => {
    expect(check({ counts: { [NEW]: 2 } })).toEqual([
      `${NEW}: 2 types; move them to a sibling .types.ts`,
    ]);
  });

  it('fails a baselined file the branch touches until it is clean', () => {
    expect(
      check({ counts: { [OLD]: 3 }, baseline: { [OLD]: 3 }, touched: [OLD] }),
    ).toEqual([
      `${OLD}: 3 types in a baselined file this branch touches; move them to a sibling .types.ts and drop it from ${BASELINE_PATH}`,
    ]);
  });

  it('fails a baselined file above its count', () => {
    expect(check({ counts: { [OLD]: 4 }, baseline: { [OLD]: 3 } })).toEqual([
      `${OLD}: 4 types, above its baseline of 3; move them to a sibling .types.ts`,
    ]);
  });

  it('fails an entry whose file is clean or gone, so the baseline shrinks', () => {
    expect(
      check({ counts: { [OLD]: 1 }, baseline: { [OLD]: 3, [NEW]: 2 } }),
    ).toEqual([
      `${BASELINE_PATH}: ${NEW} is clean or gone; remove its entry`,
      `${BASELINE_PATH}: ${OLD} is clean or gone; remove its entry`,
    ]);
  });

  it('fails an entry added or raised since the merge base', () => {
    expect(
      check({
        counts: { [OLD]: 4, [NEW]: 2 },
        baseline: { [OLD]: 4, [NEW]: 2 },
        baseBaseline: { [OLD]: 3 },
      }),
    ).toEqual([
      `${BASELINE_PATH}: ${NEW} was added or raised; the baseline only shrinks`,
      `${BASELINE_PATH}: ${OLD} was added or raised; the baseline only shrinks`,
    ]);
  });

  it('accepts the whole baseline when it is new at the merge base', () => {
    expect(
      check({
        counts: { [OLD]: 3 },
        baseline: { [OLD]: 3 },
        baseBaseline: null,
      }),
    ).toEqual([]);
  });
});
