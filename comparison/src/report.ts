import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { VIEWPORTS } from '@/capture';
import type { Coverage } from '@/coverage';
import {
  type Decision,
  decide,
  type Finding,
  unitHolds,
  whereOf,
} from '@/decision';
import type { Selection } from '@/journey-selection';
import {
  countsLine,
  coverageSection,
  journeysSection,
  unstableCaptures,
  unstableSection,
} from '@/report-text';
import { parseRouteTree } from '@/routes';
import { readLog } from '@/run-unit';
import { screensPersonas } from '@/screens-personas';
import type { Unit } from '@/unit';

/**
 * The run's report (seam):
 *
 *   bun comparison/src/report.ts --units <dir>... --log <behaviour log>
 *     --routes <branch routeTree.gen.ts> --out <dir> [--commit <sha>]
 *
 * Each `--units` is a unit directory (holding unit.json) or a folder of them.
 * Applies the log and the route-tree coverage rule and writes report.json
 * {pass, commit, explained, unexplained, invalid?, pending, counts, journeys?,
 * coverage?, unstable} and report.md. Journeys' findings are listed per step; the
 * inventory coverage check (#1564) fails the run on its errors.
 */

interface LoadedUnit {
  unit: Unit;
  dir: string;
}

export function loadUnits(dirs: string[]): LoadedUnit[] {
  return dirs.flatMap((dir) => {
    const file = path.join(dir, 'unit.json');
    if (existsSync(file)) {
      return [{ unit: JSON.parse(readFileSync(file, 'utf8')) as Unit, dir }];
    }
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(dir, entry.name))
      .filter((child) => existsSync(path.join(child, 'unit.json')))
      .map((child) => ({
        unit: JSON.parse(
          readFileSync(path.join(child, 'unit.json'), 'utf8'),
        ) as Unit,
        dir: child,
      }));
  });
}

export interface Report extends Decision {
  commit: string | null;
  pending: string[];
  counts: {
    units: number;
    screens: number;
    same: number;
    journeys?: number;
    steps?: number;
  };
  /** Which journeys ran and why; absent when the journeys lane did not run. */
  journeys?: Selection;
  coverage?: Coverage;
  /** Captures that never settled (`unstableCaptures`); not a failure. */
  unstable?: string[];
}

export type Lane = 'screens' | 'journeys';

function imagesOf(finding: Finding, unitDir: string | undefined, out: string) {
  if (!finding.images || !unitDir) return '';
  return (['baseline', 'branch', 'diff'] as const)
    .flatMap((side) => {
      const image = finding.images?.[side];
      return image
        ? [`[${side}](${path.relative(out, path.join(unitDir, image))})`]
        : [];
    })
    .join(' · ');
}

function line(
  finding: Finding,
  dirOf: (finding: Finding) => string | undefined,
  out: string,
) {
  const where = whereOf(finding);
  const why = finding.explainedBy
    ? ` — ${finding.explainedBy.change} (${finding.explainedBy.child}, \`${finding.explainedBy.key}\`)`
    : '';
  const error = finding.error ? ` — ${finding.error}` : '';
  const images = imagesOf(finding, dirOf(finding), out);
  return `- **${finding.kind}** ${where}${why}${error}${images ? ` — ${images}` : ''}`;
}

export function renderMarkdown(
  report: Report,
  dirOf: (finding: Finding) => string | undefined,
  out: string,
): string {
  const verdict = report.invalid ? 'INVALID' : report.pass ? 'PASS' : 'FAIL';
  return [
    `# Comparison: ${verdict}`,
    '',
    `Commit: ${report.commit ?? 'unknown'}`,
    '',
    countsLine(report),
    ...(report.invalid ? ['', `**Invalid:** ${report.invalid}`] : []),
    ...journeysSection(report),
    ...coverageSection(report),
    ...unstableSection(report),
    '',
    '## Unexplained',
    '',
    ...(report.unexplained.length
      ? report.unexplained.map((finding) => line(finding, dirOf, out))
      : ['None.']),
    '',
    '## Explained',
    '',
    ...(report.explained.length
      ? report.explained.map((finding) => line(finding, dirOf, out))
      : ['None.']),
    '',
    '## Pending personas',
    '',
    ...(report.pending.length
      ? report.pending.map((reason) => `- ${reason}`)
      : ['None.']),
    '',
  ].join('\n');
}

export interface WriteReportInput {
  unitDirs: string[];
  logFile: string;
  routesFile: string;
  out: string;
  commit: string | null;
  /** The lanes the run ran; each lane's expected units must be there. */
  lanes?: Lane[];
  journeys?: Selection;
  coverage?: Coverage;
}

export function writeReport(input: WriteReportInput): Report {
  const loaded = loadUnits(input.unitDirs);
  const lanes = input.lanes ?? ['screens'];
  const personas = screensPersonas();
  const runnable = personas.filter((persona) => persona.kind !== 'pending');
  const units = loaded.map(({ unit }) => unit);
  const decision = decide({
    units,
    routes: parseRouteTree(readFileSync(input.routesFile, 'utf8')),
    log: readLog(input.logFile),
    expected: lanes.includes('screens')
      ? runnable.flatMap(({ key }) =>
          Object.keys(VIEWPORTS).map((viewport) => ({
            persona: key,
            viewport,
          })),
        )
      : [],
    expectedJourneys: input.journeys?.selected.map(({ id }) => id) ?? [],
  });
  const results = units.flatMap((unit) =>
    unit.lane === 'screens' ? unit.results : [],
  );
  const journeyUnits = units.filter((unit) => unit.lane === 'journey');
  const coverageFails = input.coverage ? !input.coverage.pass : false;
  const report: Report = {
    ...decision,
    pass: decision.pass && !coverageFails,
    commit: input.commit,
    pending: personas.flatMap((persona) =>
      persona.kind === 'pending' ? [persona.reason] : [],
    ),
    counts: {
      units: loaded.length,
      screens: results.length,
      same: results.filter((result) => result.status === 'same').length,
      ...(lanes.includes('journeys')
        ? {
            journeys: journeyUnits.length,
            steps: journeyUnits.reduce(
              (sum, unit) => sum + unit.steps.length,
              0,
            ),
          }
        : {}),
    },
    ...(input.journeys ? { journeys: input.journeys } : {}),
    ...(input.coverage ? { coverage: input.coverage } : {}),
    unstable: unstableCaptures(units),
  };
  const dirOf = (finding: Finding) =>
    loaded.find(({ unit }) => unitHolds(unit, finding))?.dir;
  mkdirSync(input.out, { recursive: true });
  writeFileSync(
    path.join(input.out, 'report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  writeFileSync(
    path.join(input.out, 'report.md'),
    renderMarkdown(report, dirOf, input.out),
  );
  return report;
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      units: { type: 'string', multiple: true },
      log: { type: 'string' },
      routes: { type: 'string' },
      out: { type: 'string' },
      commit: { type: 'string' },
    },
  });
  if (!values.units?.length || !values.log || !values.routes || !values.out) {
    console.error(
      'usage: report.ts --units <dir>... --log <file> --routes <routeTree.gen.ts> --out <dir> [--commit <sha>]',
    );
    process.exit(2);
  }
  const report = writeReport({
    unitDirs: values.units,
    logFile: values.log,
    routesFile: values.routes,
    out: path.resolve(values.out),
    commit: values.commit ?? null,
  });
  console.log(
    readFileSync(path.join(values.out, 'report.md'), 'utf8')
      .split('\n')
      .slice(0, 6)
      .join('\n'),
  );
  process.exit(report.pass ? 0 : 1);
}
