import { homedir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { BASELINE_TAG, runPath } from '@/baseline';
import { VIEWPORTS } from '@/capture';
import { newRunId, sharedServerUrl, withRunDatabases } from '@/databases';
import { prepareSide, stopSide } from '@/prepare-side';
import { writeReport } from '@/report';
import { BEHAVIOUR_LOG, ROUTE_TREE } from '@/run-unit';
import { screensPersonas } from '@/screens-personas';
import { renderDay, type SideInfo } from '@/side';

/**
 * The screens lane on this machine (#1561):
 *
 *   bun comparison/src/run.ts --ref <commit> [--anchor YYYY-MM-DD] [--concurrency N]
 *
 * Prepares `modules-baseline` and the commit, runs every persona × viewport
 * unit here (#1562's queue replaces this loop), writes the report under
 * `~/.cache/church-comparison/runs/<run>/report`, then stops both sides and
 * drops the run's databases. Exits 0 only when the report passes.
 */

const DEFAULT_CONCURRENCY = 2;

interface UnitJob {
  id: string;
  args: string[];
}

async function runUnits(
  jobs: UnitJob[],
  sides: { baseline: string; branch: string },
  unitsDir: string,
  concurrency: number,
) {
  const queue = [...jobs];
  const failures: string[] = [];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const child = Bun.spawn(
        [
          'bun',
          path.join(import.meta.dir, 'run-unit.ts'),
          ...job.args,
          '--baseline',
          sides.baseline,
          '--branch',
          sides.branch,
          '--out',
          path.join(unitsDir, job.id),
        ],
        { stdout: 'inherit', stderr: 'inherit' },
      );
      if ((await child.exited) !== 0) failures.push(job.id);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  return failures;
}

async function main() {
  const { values } = parseArgs({
    options: {
      ref: { type: 'string' },
      anchor: { type: 'string' },
      concurrency: { type: 'string' },
    },
  });
  if (!values.ref) {
    console.error(
      'usage: run.ts --ref <commit> [--anchor YYYY-MM-DD] [--concurrency N]',
    );
    process.exit(2);
  }
  const run = newRunId();
  const anchor = values.anchor ?? renderDay();
  const out = path.join(homedir(), runPath({ run }));
  const unitsDir = path.join(out, 'units');
  const serverUrl = sharedServerUrl();
  const sides: SideInfo[] = [];
  console.log(`run ${run}: ${BASELINE_TAG} vs ${values.ref}, anchor ${anchor}`);
  const report = await withRunDatabases({
    serverUrl,
    run,
    body: async () => {
      try {
        const prepare = (side: 'baseline' | 'branch', ref: string) =>
          prepareSide({ side, ref, anchor, run, out: path.join(out, side) });
        sides.push(await prepare('baseline', BASELINE_TAG));
        const branch = await prepare('branch', values.ref as string);
        sides.push(branch);
        const jobs = screensPersonas()
          .filter((persona) => persona.kind !== 'pending')
          .flatMap(({ key }) =>
            Object.keys(VIEWPORTS).map((viewport) => ({
              id: `screens-${key}-${viewport}`,
              args: [
                '--lane',
                'screens',
                '--persona',
                key,
                '--viewport',
                viewport,
              ],
            })),
          );
        const failed = await runUnits(
          jobs,
          {
            baseline: path.join(out, 'baseline', 'side.json'),
            branch: path.join(out, 'branch', 'side.json'),
          },
          unitsDir,
          Number(values.concurrency ?? DEFAULT_CONCURRENCY),
        );
        if (failed.length > 0)
          console.error(`units that failed: ${failed.join(', ')}`);
        return writeReport({
          unitDirs: [unitsDir],
          logFile: path.join(branch.worktree, BEHAVIOUR_LOG),
          routesFile: path.join(branch.worktree, ROUTE_TREE),
          out: path.join(out, 'report'),
          commit: branch.commit,
        });
      } finally {
        // Servers stop before their databases are dropped.
        for (const side of sides) stopSide(side);
      }
    },
  });
  console.log(
    `run ${run}: ${report.invalid ? 'INVALID' : report.pass ? 'PASS' : 'FAIL'} — ${report.counts.units} units, ${report.counts.screens} screens, ${report.unexplained.length} unexplained, ${report.explained.length} explained; ${path.join(out, 'report', 'report.md')}`,
  );
  process.exit(report.pass ? 0 : 1);
}

if (import.meta.main) await main();
