/**
 * The behaviour log (`docs/modules-behaviour-changes.md` on the branch): the
 * harness's only input about intended changes. Each row of its `## Log` table
 * explains differences through keys; the formats are documented in the log.
 */

export interface RouteKey {
  kind: 'route';
  route: string;
  persona: string;
  viewport: string;
  text: string;
}

export interface MoveKey {
  kind: 'move';
  from: string;
  to: string;
  text: string;
}

/** A route only the branch has (`new:`) or only the baseline has (`removed:`). */
export interface PresenceKey {
  kind: 'new' | 'removed';
  route: string;
  text: string;
}

export interface JourneyKey {
  kind: 'journey';
  id: string;
  text: string;
}

/** An explained API change (`api:<operationId>`), ignored for screen/journey matching. */
export interface ApiKey {
  kind: 'api';
  operationId: string;
  text: string;
}

export type LogKey = RouteKey | MoveKey | PresenceKey | JourneyKey | ApiKey;

export interface LogEntry {
  change: string;
  child: string;
  reason: string;
  keys: LogKey[];
}

const ROUTE_KEY = /^route:(.+) · persona:(.+) · viewport:(.+)$/;
const MOVE_KEY = /^move:(\/\S*) → (\/\S*)$/;
const PRESENCE_KEY = /^(new|removed):(\/\S*)$/;
const JOURNEY_KEY = /^journey:(\S+)$/;
const API_KEY = /^api:((?:[A-Z]+ )?\S+)$/;

/** The route tree names `/app/people/` as `/app/people`; `/` stays. */
function routePath(path: string): string {
  return path.replace(/(?<=.)\/$/, '');
}

function parseKey(text: string): LogKey {
  const route = ROUTE_KEY.exec(text);
  if (route) {
    return {
      kind: 'route',
      route: routePath(route[1] as string),
      persona: route[2] as string,
      viewport: route[3] as string,
      text,
    };
  }
  const move = MOVE_KEY.exec(text);
  if (move) {
    return {
      kind: 'move',
      from: move[1] as string,
      to: move[2] as string,
      text,
    };
  }
  const presence = PRESENCE_KEY.exec(text);
  if (presence) {
    return {
      kind: presence[1] as PresenceKey['kind'],
      route: routePath(presence[2] as string),
      text,
    };
  }
  const journey = JOURNEY_KEY.exec(text);
  if (journey) {
    return { kind: 'journey', id: journey[1] as string, text };
  }
  const api = API_KEY.exec(text);
  if (api) {
    return { kind: 'api', operationId: api[1] as string, text };
  }
  throw new Error(`behaviour log: unreadable key \`${text}\``);
}

function cellsOf(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

/** The `## Log` section's rows, each with its keys parsed. */
export function parseBehaviourLog(markdown: string): LogEntry[] {
  const lines = markdown.split('\n');
  const start = lines.findIndex((line) => line.trim() === '## Log');
  if (start === -1) {
    throw new Error('behaviour log: no "## Log" section');
  }
  const rows = lines
    .slice(start + 1)
    .filter((line) => line.trim().startsWith('|'))
    .slice(2);
  return rows.map((row) => {
    const [change = '', child = '', reason = '', explains = ''] = cellsOf(row);
    const keys = [...explains.matchAll(/`([^`]+)`/g)].map((match) =>
      parseKey(match[1] as string),
    );
    return { change, child, reason, keys };
  });
}

/** A screen that differs, a route only one side has, or a journey whose steps differ. */
export type Difference =
  | { kind: 'screen'; route: string; persona: string; viewport: string }
  | { kind: 'new' | 'removed'; route: string }
  | { kind: 'journey'; id: string };

export interface Explanation {
  entry: LogEntry;
  key: LogKey;
}

/** `*` stands for any run of characters, `/` included; the rest is literal. */
function matchesPattern(pattern: string, value: string): boolean {
  const source = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${source}$`).test(value);
}

function keyExplains(key: LogKey, difference: Difference): boolean {
  if (difference.kind === 'screen') {
    return (
      key.kind === 'route' &&
      matchesPattern(key.route, difference.route) &&
      matchesPattern(key.persona, difference.persona) &&
      matchesPattern(key.viewport, difference.viewport)
    );
  }
  if (difference.kind === 'journey') {
    return key.kind === 'journey' && matchesPattern(key.id, difference.id);
  }
  return key.kind === difference.kind && key.route === difference.route;
}

/** The first log entry and key that explain the difference, if any. */
export function explain(
  log: LogEntry[],
  difference: Difference,
): Explanation | undefined {
  for (const entry of log) {
    const key = entry.keys.find((candidate) =>
      keyExplains(candidate, difference),
    );
    if (key) {
      return { entry, key };
    }
  }
  return undefined;
}
