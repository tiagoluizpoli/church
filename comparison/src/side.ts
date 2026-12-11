import { readFileSync } from 'node:fs';
import { now, today } from '@church/time';
import type { Side } from '@/baseline';
import { RENDER_TIME_ZONE } from '@/unit';

/** `<out>/side.json`, written by `prepare-side.ts` once the side is served. */
export interface SideInfo {
  side: Side;
  ref: string;
  commit: string;
  /** The web app's origin, as the side's `.env.local` names it. */
  baseUrl: string;
  /** The API's origin; sign-in goes there. */
  serverUrl: string;
  /** The database the side's server reads: the run's screens copy. */
  database: string;
  /** São Paulo day the side was prepared on. */
  startedOn: string;
  run: string;
  anchor: string;
  /** Absolute path of the side's worktree on the machine that served it. */
  worktree: string;
  /** Process group leaders of the side's server and web app. */
  pids: number[];
}

export function readSide(path: string): SideInfo {
  return JSON.parse(readFileSync(path, 'utf8')) as SideInfo;
}

/** Today in the render time zone, `YYYY-MM-DD`. */
export function renderDay(): string {
  return today({ instant: now(), timeZone: RENDER_TIME_ZONE });
}
