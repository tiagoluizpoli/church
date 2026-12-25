import { homedir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { BASELINE_TAG, runPath } from '@/baseline';
import { VIEWPORTS } from '@/capture';
import { coverageFor, coverageSummary, GAPS_FAIL_BY_DEFAULT } from '@/coverage';
import { newRunId } from '@/databases';
import { distributeRun } from '@/distribute';
import { selectHosts } from '@/hosts';
import { planJourneys, type Selection } from '@/journey-selection';
import type { Unit } from '@/queue';
import { type Lane, writeReport } from '@/report';
import { ROUTE_TREE } from '@/routes';
import { acquireRunLock } from '@/run-lock';
import { BEHAVIOUR_LOG } from '@/run-unit';
import { screensPersonas } from '@/screens-personas';
import { readSide, renderDay } from '@/side';

/**
 * A comparison run, spread over the machines (#1561, #1562, #1564):
 *
 *   bun comparison/src/run.ts --ref <commit> [--anchor YYYY-MM-DD]
 *     [--hosts pc,laptop,homelab] [--lanes screens,journeys]
 *     [--base <ref> | --journey <leaf id>...] [--strict-coverage | --no-strict-coverage]
 *     [--baseline <commit>]
 *
 * This machine runs the harness from this checkout, the others from a copy at
 * its HEAD (so it must be pushed). Each prepares the baseline (`--baseline`,
 * default the tag `modules-baseline`; its worktree is rebuilt on change) and the
 * commit (only the baseline when they are one commit: a proof run) and takes
 * units from the queue (`src/distribute.ts`): persona × viewport units on the screens
 * lane first, then one unit per journey. Journeys: every registered one (full
 * mode), only those the commit's changes since `--base` affect
 * (`src/journey-selection.ts`), or the ones named. The coverage check runs
 * with the journeys lane. Results come back to
 * `~/.cache/church-comparison/runs/<run>` here, where the one report is
 * written. Sides, locks and the run's databases are released at the end, also
 * on failure. Exits 0 only when the report passes.
 */

const LANES: Lane[] = ['screens', 'journeys'];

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
      lanes: { type: 'string' },
      base: { type: 'string' },
      baseline: { type: 'string' },
      journey: { type: 'string', multiple: true },
      'strict-coverage': { type: 'boolean' },
      'no-strict-coverage': { type: 'boolean' },
    },
  });
  const lanes = (values.lanes?.split(',') ?? LANES) as Lane[];
  if (!values.ref || lanes.some((lane) => !LANES.includes(lane))) {
    console.error(
      'usage: run.ts --ref <commit> [--anchor YYYY-MM-DD] [--hosts pc,laptop,homelab] [--lanes screens,journeys] [--base <ref> | --journey <leaf id>...] [--strict-coverage | --no-strict-coverage] [--baseline <commit>]',
    );
    process.exit(2);
  }
  const strictCoverage = values['strict-coverage']
    ? true
    : values['no-strict-coverage']
      ? false
      : GAPS_FAIL_BY_DEFAULT;
  const hosts = selectHosts(values.hosts?.split(','));
  const harnessRef = git('rev-parse', 'HEAD');
  // The other machines fetch the harness from origin.
  if (!git('branch', '-r', '--contains', harnessRef)) {
    throw new Error(
      `push the harness first: ${harnessRef} is on no remote branch`,
    );
  }
  const baseline = values.baseline ?? BASELINE_TAG;
  const baselineRef = git('rev-parse', `${baseline}^{commit}`);
  const run = newRunId();
  await acquireRunLock({
    run,
    log: (line) => console.log(`run ${run}: ${line}`),
  });
  const anchor = values.anchor ?? renderDay();
  const out = path.join(homedir(), runPath({ run }));
  const started = performance.now();
  console.log(
    `run ${run}: ${baseline} vs ${values.ref}, anchor ${anchor}, on ${hosts.map((h) => h.name).join(', ')}`,
  );
  const screensUnits: Unit[] = lanes.includes('screens')
    ? screensPersonas()
        .filter((persona) => persona.kind !== 'pending')
        .flatMap(({ key }) =>
          Object.keys(VIEWPORTS).map((viewport) => ({
            id: `screens-${key}-${viewport}`,
            kind: 'screens' as const,
            args: [
              '--lane',
              'screens',
              '--persona',
              key,
              '--viewport',
              viewport,
            ],
          })),
        )
    : [];
  const branchRef = git('rev-parse', `${values.ref}^{commit}`);
  let journeys: Selection | undefined;
  // Planned once this PC's branch worktree exists: affected mode reads it.
  const units = async (): Promise<Unit[]> => {
    if (!lanes.includes('journeys')) return screensUnits;
    journeys = await planJourneys({
      ids: values.journey,
      base: values.base,
      commit: branchRef,
      // In a proof run the baseline's worktree plays the branch too.
      baselineWorktree: readSide(path.join(out, 'baseline', 'side.json'))
        .worktree,
      branchWorktree: readSide(path.join(out, 'branch', 'side.json')).worktree,
    });
    const fallback = journeys.fallback
      ? ` (every journey: ${journeys.fallback})`
      : '';
    console.log(
      `journeys ${journeys.mode}: ${journeys.selected.length} selected${fallback}`,
    );
    for (const { id, reasons } of journeys.selected) {
      console.log(`  ${id}: ${reasons.join('; ')}`);
    }
    return [
      ...screensUnits,
      ...journeys.selected.map(({ id }) => ({
        id: `journey-${id}`,
        kind: 'journey' as const,
        args: ['--lane', 'journey', '--journey', id],
      })),
    ];
  };
  const outcome = await distributeRun({
    plan: {
      run,
      harnessRef,
      localHarness: git('rev-parse', '--show-toplevel'),
      baselineRef,
      branchRef,
      anchor,
      clones: {},
    },
    units,
    hosts,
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
  // The named E2E tests must still exist on the branch.
  const coverage = lanes.includes('journeys')
    ? coverageFor({
        webDir: path.join(branch.worktree, 'apps', 'web'),
        strict: strictCoverage,
      })
    : undefined;
  if (coverage) console.log(`coverage: ${coverageSummary(coverage)}`);
  const report = await writeReport({
    unitDirs: [path.join(out, 'units')],
    logFile: path.join(branch.worktree, BEHAVIOUR_LOG),
    routesFile: path.join(branch.worktree, ROUTE_TREE),
    out: path.join(out, 'report'),
    commit: branch.commit,
    lanes,
    ...(journeys ? { journeys } : {}),
    ...(coverage ? { coverage } : {}),
  });
  const minutes = ((performance.now() - started) / 60_000).toFixed(1);
  console.log(
    `run ${run}: ${report.invalid ? 'INVALID' : report.pass ? 'PASS' : 'FAIL'} — ${report.counts.units} units, ${report.counts.screens} screens, ${report.counts.steps ?? 0} journey steps, ${report.unexplained.length} unexplained, ${report.explained.length} explained, ${minutes} min; ${path.join(out, 'report', 'report.md')}`,
  );
  process.exit(report.pass ? 0 : 1);
}

if (import.meta.main) await main();
