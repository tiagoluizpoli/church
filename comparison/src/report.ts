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
import { type Decision, decide, type Finding } from '@/decision';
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
 * {pass, commit, explained, unexplained, invalid?, pending, counts} and report.md.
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
  counts: { units: number; screens: number; same: number };
}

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
  const where = `\`${finding.route}\` · ${finding.persona} · ${finding.viewport}`;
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
    `# Screens comparison: ${verdict}`,
    '',
    `Commit: ${report.commit ?? 'unknown'}`,
    '',
    `${report.counts.units} units, ${report.counts.screens} screens compared, ${report.counts.same} the same; ${report.unexplained.length} unexplained, ${report.explained.length} explained.`,
    ...(report.invalid ? ['', `**Invalid:** ${report.invalid}`] : []),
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
}

export function writeReport(input: WriteReportInput): Report {
  const loaded = loadUnits(input.unitDirs);
  const personas = screensPersonas();
  const runnable = personas.filter((persona) => persona.kind !== 'pending');
  const decision = decide({
    units: loaded.map(({ unit }) => unit),
    routes: parseRouteTree(readFileSync(input.routesFile, 'utf8')),
    log: readLog(input.logFile),
    expected: runnable.flatMap(({ key }) =>
      Object.keys(VIEWPORTS).map((viewport) => ({ persona: key, viewport })),
    ),
  });
  const results = loaded.flatMap(({ unit }) => unit.results);
  const report: Report = {
    ...decision,
    commit: input.commit,
    pending: personas.flatMap((persona) =>
      persona.kind === 'pending' ? [persona.reason] : [],
    ),
    counts: {
      units: loaded.length,
      screens: results.length,
      same: results.filter((result) => result.status === 'same').length,
    },
  };
  const dirOf = (finding: Finding) =>
    loaded.find(
      ({ unit }) =>
        unit.persona === finding.persona && unit.viewport === finding.viewport,
    )?.dir;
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
