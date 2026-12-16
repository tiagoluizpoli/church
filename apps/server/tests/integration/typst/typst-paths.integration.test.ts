import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  TYPST_BINARY,
  TYPST_VERSION,
} from '@/modules/scheduling/infrastructure/typst/typst-paths';

describe('Typst CLI renderer', () => {
  it('runs the pinned Typst version', () => {
    expect(
      execFileSync(TYPST_BINARY, ['--version'], { encoding: 'utf8' }),
    ).toMatch(new RegExp(`^typst ${TYPST_VERSION.replaceAll('.', '\\.')} `));
  });
});
