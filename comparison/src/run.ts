import { homedir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { BASELINE_TAG, runPath } from '@/baseline';
import { VIEWPORTS } from '@/capture';
import { newRunId, sharedServerUrl } from '@/databases';
import { distributeRun } from '@/distribute';
import { HOSTS } from '@/hosts';
import type { Unit } from '@/queue';
import { writeReport } from '@/report';
import { BEHAVIOUR_LOG, ROUTE_TREE } from '@/run-unit';
import { screensPersonas } from '@/screens-personas';
import { readSide, renderDay } from '@/side';

/**
 * The screens lane, spread over the machines (#1561, #1562):
 *
 *   bun comparison/src/run.ts --ref <commit> [--anchor YYYY-MM-DD] [--hosts pc,laptop,homelab]
 *
 * Every machine checks the harness out at this checkout's HEAD (so it must be
 * pushed), prepares `modules-baseline` and the commit, and takes persona ×
 * viewport units from the queue (`src/distribute.ts`). Results come back to
 * `~/.cache/church-comparison/runs/<run>` here, where the one report is
 * written. Sides, locks and the run's databases are released at the end, also
 * on failure. Exits 0 only when the report passes.
 */

function git(...args: string[]) {
  const result = Bun.spawnSync(['git', ...args]);
  if (result.exitCode !== 0)
    throw new Error(`git ${args.join(' ')}: ${result.stderr.toString()}`);
  return result.stdout.toString().trim();
}

async function main() {
  const { values } = parseArgs({
    options: {
      ref: { type: 'string' },
      anchor: { type: 'string' },
      hosts: { type: 'string' },
    },
  });
  if (!values.ref) {
    console.error(
      'usage: run.ts --ref <commit> [--anchor YYYY-MM-DD] [--hosts pc,laptop,homelab]',
    );
    process.exit(2);
  }
  const harnessRef = git('rev-parse', 'HEAD');
  // The other machines fetch the harness from origin.
  if (!git('branch', '-r', '--contains', harnessRef)) {
    throw new Error(
      `push the harness first: ${harnessRef} is on no remote branch`,
    );
  }
  const names = values.hosts?.split(',');
  const hosts = names
    ? HOSTS.filter((host) => names.includes(host.name))
    : HOSTS;
  const run = newRunId();
  const anchor = values.anchor ?? renderDay();
  const out = path.join(homedir(), runPath({ run }));
  const started = performance.now();
  console.log(
    `run ${run}: ${BASELINE_TAG} vs ${values.ref}, anchor ${anchor}, on ${hosts.map((h) => h.name).join(', ')}`,
  );
  const units: Unit[] = screensPersonas()
    .filter((persona) => persona.kind !== 'pending')
    .flatMap(({ key }) =>
      Object.keys(VIEWPORTS).map((viewport) => ({
        id: `screens-${key}-${viewport}`,
        kind: 'screens' as const,
        args: ['--lane', 'screens', '--persona', key, '--viewport', viewport],
      })),
    );
  const outcome = await distributeRun({
    plan: {
      run,
      harnessRef,
      baselineRef: git('rev-parse', `${BASELINE_TAG}^{commit}`),
      branchRef: git('rev-parse', `${values.ref}^{commit}`),
      anchor,
      clones: {},
    },
    units,
    hosts,
    serverUrl: sharedServerUrl(),
    log: (line) => console.log(`queue ${line}`),
  });
  const perHost = Object.groupBy(outcome.results, (result) => result.host);
  for (const [host, results = []] of Object.entries(perHost)) {
    console.log(`${host}: ${results.map((r) => r.unit).join(', ')}`);
  }
  for (const { host, reason } of outcome.offline)
    console.log(`${host}: offline (${reason})`);
  const failed = outcome.results.filter((result) => !result.ok);
  for (const { unit, host, error } of failed)
    console.error(`unit ${unit} failed on ${host}: ${error}`);
  const branch = readSide(path.join(out, 'branch', 'side.json'));
  const report = await writeReport({
    unitDirs: [path.join(out, 'units')],
    logFile: path.join(branch.worktree, BEHAVIOUR_LOG),
    routesFile: path.join(branch.worktree, ROUTE_TREE),
    out: path.join(out, 'report'),
    commit: branch.commit,
  });
  const minutes = ((performance.now() - started) / 60_000).toFixed(1);
  console.log(
    `run ${run}: ${report.invalid ? 'INVALID' : report.pass ? 'PASS' : 'FAIL'} — ${report.counts.units} units, ${report.counts.screens} screens, ${report.unexplained.length} unexplained, ${report.explained.length} explained, ${minutes} min; ${path.join(out, 'report', 'report.md')}`,
  );
  process.exit(report.pass ? 0 : 1);
}

if (import.meta.main) await main();
