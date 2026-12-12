import path from 'node:path';
import { expect, test } from 'bun:test';

const HARNESS_DIR = path.join(import.meta.dir, '..');
const TSC_TIMEOUT_MS = 120_000;

// The harness has no build step, so `bun test` is where a type error in a journey or the
// engine shows up.
test(
  'the harness type-checks (tsc --noEmit -p comparison)',
  () => {
    const tsc = Bun.resolveSync('typescript/bin/tsc', HARNESS_DIR);
    const result = Bun.spawnSync(
      [process.execPath, tsc, '--noEmit', '-p', HARNESS_DIR],
      {
        stdout: 'pipe',
        stderr: 'pipe',
      },
    );
    const output = `${result.stdout.toString()}${result.stderr.toString()}`;
    expect(output).toBe('');
    expect(result.exitCode).toBe(0);
  },
  TSC_TIMEOUT_MS,
);
