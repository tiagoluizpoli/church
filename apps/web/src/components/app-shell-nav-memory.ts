import type { NavMemory } from '@/components/app-shell.types';

// Per browser, keyed by the nav tree's stable group ids (#1432).
const NAV_MEMORY_KEY = 'app-shell:nav:v1';

/** Desktop default: every group open, the sidebar expanded. */
export const DEFAULT_NAV_MEMORY: NavMemory = { folded: [], collapsed: false };

function storage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** What the desktop sidebar was left as; any storage or parse error is the default. */
export function readNavMemory(): NavMemory {
  try {
    const stored: unknown = JSON.parse(
      storage()?.getItem(NAV_MEMORY_KEY) ?? 'null',
    );
    if (typeof stored !== 'object' || stored === null)
      return DEFAULT_NAV_MEMORY;
    const { folded, collapsed } = stored as Record<string, unknown>;
    return {
      folded: Array.isArray(folded)
        ? folded.filter((id): id is string => typeof id === 'string')
        : [],
      collapsed: collapsed === true,
    };
  } catch {
    return DEFAULT_NAV_MEMORY;
  }
}

export function writeNavMemory(memory: NavMemory): void {
  try {
    storage()?.setItem(NAV_MEMORY_KEY, JSON.stringify(memory));
  } catch {
    // Full or blocked storage: the sidebar still works, it just forgets.
  }
}
