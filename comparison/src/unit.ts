/**
 * The units a run distributes, as `run-unit.ts` writes them to
 * `<out>/unit.json`: one persona × viewport on the screens lane, one journey
 * on the journeys lane. Image paths are relative to the unit's directory.
 */

/** The time zone every page renders in, and the one render days are counted in. */
export const RENDER_TIME_ZONE = 'America/Sao_Paulo';

export type Viewport = 'desktop' | 'phone';

export type RouteStatus = 'same' | 'diff' | 'missing';

export type CaptureSide = 'baseline' | 'branch';

/**
 * `{ unstable }` naming the sides whose capture never settled (no two
 * screenshots in a row matched before the capture gave up), or nothing. The
 * last screenshot is still compared; the report lists these, and they never
 * fail a run on their own.
 */
export function unstableOf(
  baseline: { stable: boolean },
  branch: { stable: boolean },
): { unstable?: CaptureSide[] } {
  const unstable: CaptureSide[] = [
    ...(baseline.stable ? [] : ['baseline' as const]),
    ...(branch.stable ? [] : ['branch' as const]),
  ];
  return unstable.length > 0 ? { unstable } : {};
}

export interface RouteImages {
  baseline: string;
  branch: string;
  diff: string;
}

export interface RouteResult {
  /** The key path from the branch's route tree (the baseline's for a removed route). */
  route: string;
  baselineUrl: string | null;
  branchUrl: string | null;
  status: RouteStatus;
  /** For `missing`: the side whose route tree lacks the route; absent when a capture failed. */
  missingOn?: 'baseline' | 'branch';
  /** For a failed capture: what went wrong. */
  error?: string;
  /** The sides whose capture never settled (see `unstableOf`). */
  unstable?: CaptureSide[];
  images?: Partial<RouteImages>;
}

/** The São Paulo calendar days the unit's first and last captures ran on. */
export interface RenderedOn {
  start: string;
  end: string;
}

export interface ScreensUnit {
  lane: 'screens';
  persona: string;
  viewport: Viewport;
  results: RouteResult[];
  renderedOn: RenderedOn;
}

/**
 * `same`/`diff`: both sides ran the step and their screens were compared.
 * `failed`: the step threw on one side or both; the journey stops there.
 */
export type StepStatus = 'same' | 'diff' | 'failed';

export interface StepResult {
  /** 1-based, in the journey's order. */
  index: number;
  name: string;
  status: StepStatus;
  /** The page's path after the step on each side; null when it never ran there. */
  baselineUrl: string | null;
  branchUrl: string | null;
  /** For `failed`: the sides it failed on. */
  failedOn?: ('baseline' | 'branch')[];
  error?: string;
  /** The sides whose capture never settled (see `unstableOf`). */
  unstable?: CaptureSide[];
  images?: Partial<RouteImages>;
}

/** One harness journey (#1564): its steps, run on both sides and compared after each. */
export interface JourneyUnit {
  lane: 'journey';
  /** The inventory leaf id the journey covers. */
  journey: string;
  persona: string;
  viewport: Viewport;
  steps: StepResult[];
  /** How many steps the script has; fewer results mean it stopped early. */
  stepCount: number;
  renderedOn: RenderedOn;
}

export type Unit = ScreensUnit | JourneyUnit;
