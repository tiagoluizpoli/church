import path from 'node:path';
import {
  checkInventory,
  type Inventory,
  listE2eTests,
  listLeaves,
  loadInventory,
} from '@/inventory';
import { listJourneyIds } from '@/journey';

/**
 * The coverage check (#1564): every inventory leaf is covered by an E2E test
 * that still exists, by a registered harness journey, or is `not-compared`
 * with its reason.
 *
 * - Always fails the run: a named E2E test that no longer exists, a
 *   `not-compared` leaf without its reason, any other inventory error, and a
 *   journey file whose leaf is not a `harness` leaf of the inventory.
 * - A `harness` leaf with no journey yet is a gap. Gaps are counted and listed;
 *   they fail the run only in strict mode, which is the default once
 *   `GAPS_FAIL_BY_DEFAULT` is flipped (when every harness leaf has a journey).
 *
 *   bun comparison/src/coverage.ts [--strict | --no-strict] [--web <apps/web dir>]
 */

/** Flip to true once every `harness` leaf has a journey (#1564's last slice). */
export const GAPS_FAIL_BY_DEFAULT = false;

export interface CoverageInput {
  inventory: Inventory;
  /** Leaf ids of the registered journeys (`listJourneyIds`). */
  journeyIds: string[];
  /** Every E2E test of the branch, as `listE2eTests` lists them. */
  e2eTests: ReadonlySet<string>;
  strict: boolean;
}

export interface Coverage {
  pass: boolean;
  strict: boolean;
  errors: string[];
  /** `harness` leaves with no journey yet. */
  gaps: string[];
  counts: {
    leaves: number;
    e2e: number;
    harness: number;
    journeys: number;
    notCompared: number;
  };
}

export function checkCoverage({
  inventory,
  journeyIds,
  e2eTests,
  strict,
}: CoverageInput): Coverage {
  const checked = checkInventory({ inventory, e2eTests });
  const coverageOf = new Map(
    inventory.journeys
      .flatMap(listLeaves)
      .map(({ leaf }) => [leaf.id, leaf.coverage] as const),
  );
  const registered = new Set(journeyIds);
  const errors = [...checked.errors];
  for (const id of journeyIds) {
    const coverage = coverageOf.get(id);
    if (coverage === undefined) {
      errors.push(`journey ${id}: no inventory leaf has this id`);
    } else if (coverage !== 'harness') {
      const what = typeof coverage === 'string' ? coverage : 'an E2E test';
      errors.push(`journey ${id}: its leaf is covered by ${what}, not harness`);
    }
  }
  const gaps = [...coverageOf]
    .filter(([id, coverage]) => coverage === 'harness' && !registered.has(id))
    .map(([id]) => id);
  return {
    pass: errors.length === 0 && (!strict || gaps.length === 0),
    strict,
    errors,
    gaps,
    counts: {
      leaves: checked.leaves,
      e2e: checked.e2e,
      harness: checked.harness,
      journeys: checked.harness - gaps.length,
      notCompared: checked.notCompared,
    },
  };
}

export const INVENTORY_DIR = path.join(import.meta.dir, '..', 'inventory');

/** The check against this checkout's inventory and journeys, and a web app's E2E tests. */
export function coverageFor({
  webDir,
  strict = GAPS_FAIL_BY_DEFAULT,
}: {
  webDir: string;
  strict?: boolean;
}): Coverage {
  return checkCoverage({
    inventory: loadInventory(INVENTORY_DIR),
    journeyIds: listJourneyIds(),
    e2eTests: listE2eTests(webDir),
    strict,
  });
}

/** `--strict` / `--no-strict`, else the default. */
export function strictFrom(args: string[]): boolean {
  if (args.includes('--strict')) return true;
  if (args.includes('--no-strict')) return false;
  return GAPS_FAIL_BY_DEFAULT;
}

export function coverageSummary(coverage: Coverage): string {
  const { counts } = coverage;
  return `${counts.leaves} leaves: ${counts.e2e} E2E, ${counts.journeys}/${counts.harness} harness journeys written (${coverage.gaps.length} to go), ${counts.notCompared} not compared; ${coverage.errors.length} errors${coverage.strict ? '' : ', gaps reported only'}`;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const webAt = args.indexOf('--web');
  const webDir =
    webAt >= 0 && args[webAt + 1]
      ? path.resolve(args[webAt + 1] as string)
      : path.join(import.meta.dir, '..', '..', 'apps', 'web');
  const coverage = coverageFor({ webDir, strict: strictFrom(args) });
  for (const error of coverage.errors) console.error(`✗ ${error}`);
  if (coverage.strict) {
    for (const gap of coverage.gaps) console.error(`✗ no journey: ${gap}`);
  }
  console.log(
    `coverage ${coverage.pass ? 'PASS' : 'FAIL'}: ${coverageSummary(coverage)}`,
  );
  process.exit(coverage.pass ? 0 : 1);
}
