import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';

const ROOT = join(import.meta.dir, '../../..');
const GUARD = join(ROOT, 'tooling/validation/test-integration.ts');
const { scripts } = JSON.parse(
  readFileSync(join(ROOT, 'package.json'), 'utf8'),
) as { scripts: Record<string, string> };

/** Runs the guard where `test:integration:all` only says it ran. */
function guard(args: string[], suite = 'echo suite-ran') {
  const cwd = mkdtempSync(join(tmpdir(), 'church-integration-'));
  try {
    writeFileSync(
      join(cwd, 'package.json'),
      JSON.stringify({ scripts: { 'test:integration:all': suite } }),
    );
    const result = Bun.spawnSync([process.execPath, GUARD, ...args], { cwd });
    return {
      status: result.exitCode,
      output: `${result.stdout}${result.stderr}`,
    };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

describe('bun run test:integration', () => {
  it('goes through the argument guard', () => {
    expect(scripts['test:integration']).toBe(
      'bun tooling/validation/test-integration.ts',
    );
  });

  it('runs the whole suite without arguments', () => {
    const { status, output } = guard([]);

    expect(output).toContain('suite-ran');
    expect(status).toBe(0);
  });

  it('fails when a signal kills the suite', () => {
    expect(guard([], 'kill -9 $$').status).not.toBe(0);
  });

  it('refuses a file before anything runs and names the command for one', () => {
    const { status, output } = guard(['tests/some.test.ts']);

    expect(status).toBe(1);
    expect(output).not.toContain('suite-ran');
    expect(output).toContain(
      'bunx turbo -F <package> test:integration --only -- <test path>',
    );
  });
});

describe('bun run db:generate', () => {
  it('passes --name through turbo to the package script', () => {
    // A dry run runs no task, so no migration is written.
    const [turbo = '', ...args] = (scripts['db:generate'] ?? '').split(' ');
    const end = args.includes('--') ? args.indexOf('--') : args.length;
    args.splice(end, 0, '--dry=json');

    const result = Bun.spawnSync(
      [join(ROOT, 'node_modules/.bin', turbo), ...args, '--name=probe'],
      { cwd: ROOT },
    );

    expect(`${result.stderr}`).not.toContain('--name');
    expect(result.exitCode).toBe(0);
  });
});
