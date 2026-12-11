/**
 * The unit the screens lane distributes (seam: one persona × viewport), as
 * `run-unit.ts` writes it to `<out>/unit.json`. Image paths are relative to
 * the unit's directory.
 */

/** The time zone every page renders in, and the one render days are counted in. */
export const RENDER_TIME_ZONE = 'America/Sao_Paulo';

export type Viewport = 'desktop' | 'phone';

export type RouteStatus = 'same' | 'diff' | 'missing';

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
  images?: Partial<RouteImages>;
}

/** The São Paulo calendar days the unit's first and last captures ran on. */
export interface RenderedOn {
  start: string;
  end: string;
}

export interface Unit {
  lane: 'screens';
  persona: string;
  viewport: Viewport;
  results: RouteResult[];
  renderedOn: RenderedOn;
}
