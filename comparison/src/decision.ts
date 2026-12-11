import { type Difference, explain, type LogEntry } from '@/behaviour-log';
import {
  type JourneyUnit,
  RENDER_TIME_ZONE,
  type RouteImages,
  type RouteResult,
  type ScreensUnit,
  type Unit,
} from '@/unit';

/**
 * Why something needs a look. Screens: a route differs, only one side has it,
 * or it was not captured. Journeys: a step's screens differ or it failed on
 * one side (`journey-step`, explainable by `journey:<id>`), or it failed on
 * both, which is the script's fault (`journey-broken`, never explained).
 */
export type FindingKind =
  | 'screen'
  | 'new'
  | 'removed'
  | 'not-captured'
  | 'uncovered'
  | 'unit-not-run'
  | 'journey-step'
  | 'journey-broken';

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
  /** A journeys-lane finding: the leaf id and the step. */
  journey?: string;
  step?: { index: number; name: string };
}

/** Where a finding is, in words the report and the PR comment share. */
export function whereOf(finding: Finding): string {
  if (!finding.journey) {
    return `\`${finding.route}\` · ${finding.persona} · ${finding.viewport}`;
  }
  const step = finding.step
    ? ` · step ${finding.step.index} “${finding.step.name}”`
    : '';
  const who =
    finding.persona === '*'
      ? ''
      : ` · ${finding.persona} · ${finding.viewport}`;
  return `\`journey:${finding.journey}\`${step}${who}`;
}

/** Whether a unit holds the finding (its images are in that unit's folder). */
export function unitHolds(unit: Unit, finding: Finding): boolean {
  if (unit.lane === 'journey') return unit.journey === finding.journey;
  return (
    !finding.journey &&
    unit.persona === finding.persona &&
    unit.viewport === finding.viewport
  );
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
  /** Every journey the run must hold a unit for. */
  expectedJourneys?: string[];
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
  if (finding.kind === 'journey-step' && finding.journey) {
    return { kind: 'journey', id: finding.journey };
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
function uncoveredOf(unit: ScreensUnit, routes: string[]): Finding[] {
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

function journeyFindingsOf(unit: JourneyUnit): Finding[] {
  return unit.steps
    .filter((step) => step.status !== 'same')
    .map(
      (step): Finding => ({
        kind:
          step.status === 'failed' && step.failedOn?.length === 2
            ? 'journey-broken'
            : 'journey-step',
        persona: unit.persona,
        viewport: unit.viewport,
        route: step.branchUrl ?? step.baselineUrl ?? '',
        baselineUrl: step.baselineUrl,
        branchUrl: step.branchUrl,
        journey: unit.journey,
        step: { index: step.index, name: step.name },
        ...(step.images ? { images: step.images } : {}),
        ...(step.error ? { error: step.error } : {}),
      }),
    );
}

function findingsOf(unit: ScreensUnit): Finding[] {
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
  expectedJourneys = [],
}: DecideInput): Decision {
  const explained: Finding[] = [];
  const unexplained: Finding[] = [];
  const screens = units.filter((unit) => unit.lane === 'screens');
  const journeys = units.filter((unit) => unit.lane === 'journey');
  const findings = [
    ...screens.flatMap((unit) => [
      ...findingsOf(unit),
      ...uncoveredOf(unit, routes),
    ]),
    ...journeys.flatMap(journeyFindingsOf),
  ];
  const notRun = expected
    .filter(
      ({ persona, viewport }) =>
        !screens.some(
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
  for (const journey of expectedJourneys) {
    if (journeys.some((unit) => unit.journey === journey)) continue;
    findings.push({
      kind: 'unit-not-run',
      persona: '*',
      viewport: '*',
      route: '*',
      journey,
    });
  }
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
