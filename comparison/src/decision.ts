import { type Difference, explain, type LogEntry } from '@/behaviour-log';
import {
  RENDER_TIME_ZONE,
  type RouteImages,
  type RouteResult,
  type Unit,
} from '@/unit';

/** Why a route needs a look: it differs, only one side has it, or it was not captured. */
export type FindingKind =
  | 'screen'
  | 'new'
  | 'removed'
  | 'not-captured'
  | 'uncovered'
  | 'unit-not-run';

export interface Finding {
  kind: FindingKind;
  persona: string;
  viewport: string;
  route: string;
  baselineUrl?: string | null;
  branchUrl?: string | null;
  images?: Partial<RouteImages>;
  error?: string;
  explainedBy?: { change: string; child: string; key: string };
}

export interface Decision {
  pass: boolean;
  explained: Finding[];
  unexplained: Finding[];
  invalid?: string;
}

export interface DecideInput {
  units: Unit[];
  /** The branch's route list. */
  routes: string[];
  log: LogEntry[];
  /** Every persona × viewport the run must hold a unit for. */
  expected?: { persona: string; viewport: string }[];
}

function differenceOf(finding: Finding): Difference | undefined {
  if (finding.kind === 'screen') {
    return {
      kind: 'screen',
      route: finding.route,
      persona: finding.persona,
      viewport: finding.viewport,
    };
  }
  if (finding.kind === 'new' || finding.kind === 'removed') {
    return { kind: finding.kind, route: finding.route };
  }
  return undefined;
}

/** The first difference of the given ones the log explains. */
function explainAny(log: LogEntry[], differences: Difference[]) {
  for (const difference of differences) {
    const explanation = explain(log, difference);
    if (explanation) {
      return explanation;
    }
  }
  return undefined;
}

function differencesOf(finding: Finding): Difference[] {
  if (finding.kind === 'uncovered') {
    return [
      { kind: 'new', route: finding.route },
      { kind: 'removed', route: finding.route },
    ];
  }
  const difference = differenceOf(finding);
  return difference ? [difference] : [];
}

/** The branch routes the unit has no result for. */
function uncoveredOf(unit: Unit, routes: string[]): Finding[] {
  const captured = new Set(unit.results.map((result) => result.route));
  return routes
    .filter((route) => !captured.has(route))
    .map((route) => ({
      kind: 'uncovered',
      persona: unit.persona,
      viewport: unit.viewport,
      route,
    }));
}

function kindOf(result: RouteResult): FindingKind {
  if (result.status === 'diff') {
    return 'screen';
  }
  if (result.missingOn === 'baseline') {
    return 'new';
  }
  if (result.missingOn === 'branch') {
    return 'removed';
  }
  return 'not-captured';
}

function findingsOf(unit: Unit): Finding[] {
  return unit.results
    .filter((result) => result.status !== 'same')
    .map((result) => ({
      kind: kindOf(result),
      persona: unit.persona,
      viewport: unit.viewport,
      route: result.route,
      baselineUrl: result.baselineUrl,
      branchUrl: result.branchUrl,
      ...(result.images ? { images: result.images } : {}),
      ...(result.error ? { error: result.error } : {}),
    }));
}

/** Whether the run passes: every difference explained, every route covered, one day. */
export function decide({
  units,
  routes,
  log,
  expected = [],
}: DecideInput): Decision {
  const explained: Finding[] = [];
  const unexplained: Finding[] = [];
  const findings = units.flatMap((unit) => [
    ...findingsOf(unit),
    ...uncoveredOf(unit, routes),
  ]);
  const notRun = expected
    .filter(
      ({ persona, viewport }) =>
        !units.some(
          (unit) => unit.persona === persona && unit.viewport === viewport,
        ),
    )
    .map(
      ({ persona, viewport }): Finding => ({
        kind: 'unit-not-run',
        persona,
        viewport,
        route: '*',
      }),
    );
  findings.push(...notRun);
  for (const finding of findings) {
    const explanation = explainAny(log, differencesOf(finding));
    if (explanation) {
      explained.push({
        ...finding,
        explainedBy: {
          change: explanation.entry.change,
          child: explanation.entry.child,
          key: explanation.key.text,
        },
      });
    } else {
      unexplained.push(finding);
    }
  }
  const invalid = midnightCrossing(units);
  return {
    pass: unexplained.length === 0 && !invalid,
    explained,
    unexplained,
    ...(invalid ? { invalid } : {}),
  };
}

/** Both sides must render on one day: dates relative to today must match. */
function midnightCrossing(units: Unit[]): string | undefined {
  const days = [
    ...new Set(
      units.flatMap((unit) => [unit.renderedOn.start, unit.renderedOn.end]),
    ),
  ].sort();
  if (days.length <= 1) {
    return undefined;
  }
  return `The run crossed midnight (${days.join(', ')} in ${RENDER_TIME_ZONE}): run it again.`;
}
