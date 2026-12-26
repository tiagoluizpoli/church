import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import {
  checkTestMirror,
  getTestPlacementFailures,
  readTestMirrorBaseline,
  TEST_MIRROR_BASELINE_PATH,
  TEST_SUITE_FOLDERS,
} from '../../validation/test-placement-guard';

const failuresFor = (path: string, source = '') =>
  getTestPlacementFailures({ files: [{ path, source }] });

describe('test placement guard', () => {
  it('rejects ../ climbs inside a libs/ package tests/ folder', () => {
    const path = 'libs/time/tests/a.test.ts';
    expect(failuresFor(path, "import { x } from '../src/x';")).toEqual([
      `${path}: '../src/x' climbs with ../: import it as @/…, @/tests/… or @/seeds/…`,
    ]);
  });

  it('accepts a clean file under src/', () => {
    expect(failuresFor('apps/web/src/features/x/x.ts', 'export {};')).toEqual(
      [],
    );
  });

  it('rejects test-named files under src/', () => {
    for (const path of [
      'apps/web/src/features/x/x.component.test.tsx',
      'apps/web/src/features/x/x.spec.ts',
      'apps/server/src/modules/core/domain/x.contract-spec.ts',
    ]) {
      expect(failuresFor(path)).toEqual([
        `${path}: test file under src/: move it to the project's tests/ folder`,
      ]);
    }
  });

  it('rejects test-only folders under src/', () => {
    for (const path of [
      'apps/web/src/__tests__/a.ts',
      'apps/server/src/test-support/a.ts',
      'apps/web/src/lib/__mocks__/a.ts',
      'apps/server/src/modules/core/domain/contracts/contract-tests/a.ts',
    ]) {
      expect(failuresFor(path)).toEqual([
        `${path}: test file under src/: move it to the project's tests/ folder`,
      ]);
    }
  });

  it('rejects test-library imports under src/', () => {
    const path = 'apps/web/src/lib/fake-repo.ts';
    for (const [source, module] of [
      ["import { vi } from 'vitest';", 'vitest'],
      [
        "import { render } from '@testing-library/react';",
        '@testing-library/react',
      ],
      ["import { setupServer } from 'msw/node';", 'msw/node'],
      ["import 'msw';", 'msw'],
      ["const v = await import('vitest');", 'vitest'],
    ] as const) {
      expect(failuresFor(path, source)).toEqual([
        `${path}: imports ${module} under src/: test code belongs in the project's tests/ folder`,
      ]);
    }
  });

  it('accepts test names, folders and imports under tests/', () => {
    for (const path of [
      'apps/web/tests/features/x.component.test.tsx',
      'apps/web/tests/__tests__/a.ts',
      'apps/server/tests/test-support/a.ts',
    ]) {
      expect(failuresFor(path, "import { vi } from 'vitest';")).toEqual([]);
    }
  });

  it('rejects ../ climbs inside an app tests/ folder', () => {
    const path = 'apps/server/tests/a/b.test.ts';
    for (const specifier of ['../../src/x', '../c']) {
      expect(failuresFor(path, `import { x } from '${specifier}';`)).toEqual([
        `${path}: '${specifier}' climbs with ../: import it as @/…, @/tests/… or @/seeds/…`,
      ]);
    }
    for (const specifier of ['@/x', '@/tests/c', './c']) {
      expect(failuresFor(path, `import { x } from '${specifier}';`)).toEqual(
        [],
      );
    }
  });

  it('rejects ../ climbs inside a package tests/ folder', () => {
    const path = 'packages/db/tests/a.test.ts';
    expect(failuresFor(path, "import { x } from '../src/x';")).toEqual([
      `${path}: '../src/x' climbs with ../: import it as @/…, @/tests/… or @/seeds/…`,
    ]);
  });

  it('rejects a ../ climb in vi.importActual with a type argument', () => {
    const path = 'apps/server/tests/a/b.test.ts';
    expect(
      failuresFor(
        path,
        "const m = await vi.importActual<typeof import('x')>('../c');",
      ),
    ).toEqual([
      `${path}: '../c' climbs with ../: import it as @/…, @/tests/… or @/seeds/…`,
    ]);
  });

  it('allows a ../ climb that leaves the app', () => {
    expect(
      failuresFor(
        'apps/web/tests/fixtures/x.ts',
        "import { e } from '../../../../tooling/env/e2e-environment';",
      ),
    ).toEqual([]);
  });

  it('ignores files outside src/ and an app tests/ folder', () => {
    const source = "import { vi } from 'vitest'; import { a } from '../a';";
    expect(failuresFor('tooling/x.test.ts', source)).toEqual([]);
    expect(failuresFor('apps/server/seeds/x.ts', source)).toEqual([]);
  });
});

const SOURCE =
  'apps/server/src/modules/core/application/managers/cycle-manager.ts';
const MIRRORED =
  'apps/server/tests/modules/core/application/managers/cycle-manager.unit.test.ts';
const MISPLACED =
  'apps/server/tests/modules/core/application/cycle-manager.unit.test.ts';
const SUITE = 'apps/server/tests/http/schedules.http.test.ts';
const STRAY = 'apps/server/tests/other/everything.test.ts';

const mirror = ({
  paths,
  baseline = [],
  baseBaseline = baseline,
  touched = [],
}: {
  paths: string[];
  baseline?: string[];
  baseBaseline?: string[] | null;
  touched?: string[];
}) =>
  checkTestMirror({
    paths: [SOURCE, ...paths],
    baseline,
    baseBaseline,
    touched: new Set(touched),
  });

describe('tests mirror src', () => {
  it('passes a test at its source file mirrored path, with or without a kind', () => {
    expect(
      mirror({
        paths: [
          MIRRORED,
          'apps/server/tests/modules/core/application/managers/cycle-manager.test.ts',
        ],
      }),
    ).toEqual([]);
  });

  it('fails a test named after a source file away from its mirrored path', () => {
    expect(mirror({ paths: [MISPLACED] })).toEqual([
      `${MISPLACED}: named after ${SOURCE}; move it to apps/server/tests/modules/core/application/managers/`,
    ]);
  });

  it('passes any test in a suites folder, even one sharing a source name', () => {
    expect(
      mirror({
        paths: [SUITE, 'apps/server/tests/http/cycle-manager.http.test.ts'],
      }),
    ).toEqual([]);
  });

  it('fails a test named after no source file outside a suites folder', () => {
    expect(mirror({ paths: [STRAY] })).toEqual([
      `${STRAY}: named after no source file; name it after one, or move it into a suites folder (${TEST_SUITE_FOLDERS.join(', ')})`,
    ]);
  });

  it('passes an untouched baselined misplaced test', () => {
    expect(
      mirror({ paths: [MISPLACED, STRAY], baseline: [MISPLACED, STRAY] }),
    ).toEqual([]);
  });

  it('fails a baselined test the branch touches until it is moved', () => {
    expect(
      mirror({
        paths: [MISPLACED],
        baseline: [MISPLACED],
        touched: [MISPLACED],
      }),
    ).toEqual([
      `${MISPLACED}: named after ${SOURCE}; move it to apps/server/tests/modules/core/application/managers/, in a baselined file this branch touches, and drop it from ${TEST_MIRROR_BASELINE_PATH}`,
    ]);
  });

  it('fails a baselined test renamed in place until it is moved and its entry removed', () => {
    const renamed =
      'apps/server/tests/modules/core/application/cycle-manager.test.ts';
    expect(
      mirror({ paths: [renamed], baseline: [MISPLACED], touched: [renamed] }),
    ).toEqual([
      `${renamed}: named after ${SOURCE}; move it to apps/server/tests/modules/core/application/managers/`,
      `${TEST_MIRROR_BASELINE_PATH}: ${MISPLACED} is placed or gone; remove its entry`,
    ]);
  });

  it('fails an entry whose test was moved to its mirror or deleted', () => {
    expect(mirror({ paths: [MIRRORED], baseline: [MISPLACED, STRAY] })).toEqual(
      [
        `${TEST_MIRROR_BASELINE_PATH}: ${MISPLACED} is placed or gone; remove its entry`,
        `${TEST_MIRROR_BASELINE_PATH}: ${STRAY} is placed or gone; remove its entry`,
      ],
    );
  });

  it('fails an entry added since the merge base', () => {
    expect(
      mirror({
        paths: [MISPLACED, STRAY],
        baseline: [MISPLACED, STRAY],
        baseBaseline: [MISPLACED],
      }),
    ).toEqual([
      `${TEST_MIRROR_BASELINE_PATH}: ${STRAY} was added; the baseline only shrinks`,
    ]);
  });

  it('accepts the whole baseline when it is new at the merge base', () => {
    expect(
      mirror({ paths: [MISPLACED], baseline: [MISPLACED], baseBaseline: null }),
    ).toEqual([]);
  });
});

describe('test mirror baseline', () => {
  const withRoot = (run: (root: string) => void) => {
    const root = mkdtempSync(join(tmpdir(), 'test-mirror-baseline-'));
    try {
      run(root);
    } finally {
      rmSync(root, { recursive: true });
    }
  };

  it('reads the baseline file', () => {
    withRoot((root) => {
      const file = join(root, TEST_MIRROR_BASELINE_PATH);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify([MISPLACED]));
      expect(readTestMirrorBaseline(root)).toEqual([MISPLACED]);
    });
  });

  it('fails closed when the baseline file is missing', () => {
    withRoot((root) => {
      expect(() => readTestMirrorBaseline(root)).toThrow(
        TEST_MIRROR_BASELINE_PATH,
      );
    });
  });
});
