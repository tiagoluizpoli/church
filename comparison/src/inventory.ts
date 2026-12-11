import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isCalendarDay } from '@church/time';

/**
 * The path inventory (#1563): one YAML tree per journey under
 * `comparison/inventory/`. This reader loads it, checks it and prints counts;
 * with `--review` it also writes `inventory/REVIEW.md` for the owner. The
 * harness's coverage check (#1564) builds on `loadInventory` and `listLeaves`.
 */

/**
 * `not-compared`: a hard-to-reproduce path (a transient failure, throttling, a
 * race) that stays in the inventory but that the journeys lane does not run.
 * The coverage check counts it as covered; its leaf carries a one-line `reason`.
 */
export type Coverage =
  | 'harness'
  | 'not-compared'
  | { spec: string; test: string };

export interface Leaf {
  id: string;
  outcome: string;
  coverage: Coverage;
  /** Required, on one line, when `coverage` is `not-compared`; refused otherwise. */
  reason?: string;
}

export interface InventoryNode {
  when: string;
  personas?: string[];
  branches?: InventoryNode[];
  leaf?: Leaf;
}

export interface Journey {
  journey: string;
  title: string;
  area: string;
  summary: string;
  routes: string[];
  tree: InventoryNode[];
  notes?: string[];
  /** The day the owner approved this journey's tree, `YYYY-MM-DD`. */
  approved?: string;
}

export interface Persona {
  key: string;
  name: string;
  seedUser: string | null;
  notes?: string;
}

export interface Inventory {
  journeys: Journey[];
  personas: Persona[];
}

/** One leaf with the branch conditions that lead to it, outermost first. */
export interface LeafPath {
  journey: string;
  conditions: string[];
  leaf: Leaf;
}

const SEGMENT = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PERSONAS_FILE = 'personas.yaml';

export function loadInventory(dir: string): Inventory {
  const files = readdirSync(dir)
    .filter((file) => file.endsWith('.yaml') && file !== PERSONAS_FILE)
    .sort();
  const journeys = files.map((file) => {
    const journey = Bun.YAML.parse(
      readFileSync(path.join(dir, file), 'utf8'),
    ) as Journey;
    if (`${journey.journey}.yaml` !== file) {
      throw new Error(
        `${file}: journey id "${journey.journey}" must match the file name`,
      );
    }
    return journey;
  });
  const personas = Bun.YAML.parse(
    readFileSync(path.join(dir, PERSONAS_FILE), 'utf8'),
  ) as { personas: Persona[] };
  return { journeys, personas: personas.personas };
}

export function listLeaves(journey: Journey): LeafPath[] {
  const walk = (nodes: InventoryNode[], conditions: string[]): LeafPath[] =>
    nodes.flatMap((node) => {
      const here = [...conditions, node.when];
      if (node.leaf)
        return [
          { journey: journey.journey, conditions: here, leaf: node.leaf },
        ];
      return walk(node.branches ?? [], here);
    });
  return walk(journey.tree ?? [], []);
}

export function e2eKey({ spec, test }: { spec: string; test: string }): string {
  return `${spec} :: ${test}`;
}

export interface CheckResult {
  errors: string[];
  journeys: number;
  leaves: number;
  e2e: number;
  harness: number;
  notCompared: number;
}

/** Checks shape, unique leaf ids, known personas and that every named E2E test exists. */
export function checkInventory({
  inventory,
  e2eTests,
}: {
  inventory: Inventory;
  e2eTests: ReadonlySet<string>;
}): CheckResult {
  const errors: string[] = [];
  const personaKeys = new Set(inventory.personas.map((persona) => persona.key));
  const seen = new Map<string, string>();
  let e2e = 0;
  let harness = 0;
  let notCompared = 0;
  let leaves = 0;

  const checkNodes = (
    journey: string,
    nodes: InventoryNode[] | undefined,
    where: string,
  ) => {
    if (!Array.isArray(nodes) || nodes.length === 0) {
      errors.push(`${where}: needs at least one branch`);
      return;
    }
    for (const node of nodes) {
      const at = `${where} › "${node.when}"`;
      if (!node.when) errors.push(`${where}: a branch has no "when"`);
      for (const persona of node.personas ?? []) {
        if (!personaKeys.has(persona))
          errors.push(`${at}: unknown persona "${persona}"`);
      }
      if (Boolean(node.leaf) === Boolean(node.branches)) {
        errors.push(`${at}: needs exactly one of "branches" or "leaf"`);
        continue;
      }
      if (node.branches) {
        checkNodes(journey, node.branches, at);
        continue;
      }
      const leaf = node.leaf as Leaf;
      leaves += 1;
      const segments = String(leaf.id).split('.');
      if (
        segments[0] !== journey ||
        segments.length < 2 ||
        !segments.every((s) => SEGMENT.test(s))
      ) {
        errors.push(
          `${at}: leaf id "${leaf.id}" must be ${journey}.<kebab>[.<kebab>…]`,
        );
      }
      const other = seen.get(leaf.id);
      if (other)
        errors.push(`${at}: leaf id "${leaf.id}" is also used in ${other}`);
      seen.set(leaf.id, journey);
      if (!leaf.outcome) errors.push(`${at}: leaf "${leaf.id}" has no outcome`);
      if (leaf.coverage !== 'not-compared' && leaf.reason !== undefined) {
        errors.push(
          `${at}: leaf "${leaf.id}" has a reason but is not "not-compared"`,
        );
      }
      if (leaf.coverage === 'harness') {
        harness += 1;
      } else if (leaf.coverage === 'not-compared') {
        notCompared += 1;
        if (!isOneLine(leaf.reason)) {
          errors.push(
            `${at}: leaf "${leaf.id}" is not compared and needs a one-line reason`,
          );
        }
      } else if (leaf.coverage && typeof leaf.coverage === 'object') {
        e2e += 1;
        if (!e2eTests.has(e2eKey(leaf.coverage))) {
          errors.push(`${at}: E2E test not found: ${e2eKey(leaf.coverage)}`);
        }
      } else {
        errors.push(
          `${at}: leaf "${leaf.id}" coverage must be "harness", "not-compared" or {spec, test}`,
        );
      }
    }
  };

  for (const journey of inventory.journeys) {
    if (
      journey.approved !== undefined &&
      !isCalendarDay({ value: String(journey.approved) })
    ) {
      errors.push(`${journey.journey}: "approved" must be a YYYY-MM-DD date`);
    }
    checkNodes(journey.journey, journey.tree, journey.journey);
  }
  return {
    errors,
    journeys: inventory.journeys.length,
    leaves,
    e2e,
    harness,
    notCompared,
  };
}

function isOneLine(value: unknown): boolean {
  return (
    typeof value === 'string' && value.trim() !== '' && !value.includes('\n')
  );
}

interface PlaywrightSuite {
  title: string;
  file: string;
  specs?: { title: string; file: string }[];
  suites?: PlaywrightSuite[];
}

/** Every E2E test Playwright lists, as `tests/<file> :: <describe › … › title>`. */
export function listE2eTests(webDir: string): Set<string> {
  const run = Bun.spawnSync(
    ['./node_modules/.bin/playwright', 'test', '--list', '--reporter=json'],
    { cwd: webDir, stderr: 'pipe' },
  );
  if (run.exitCode !== 0) {
    throw new Error(`playwright --list failed: ${run.stderr.toString()}`);
  }
  const report = JSON.parse(run.stdout.toString()) as {
    suites: PlaywrightSuite[];
  };
  const tests = new Set<string>();
  const walk = (suite: PlaywrightSuite, titles: string[]) => {
    for (const spec of suite.specs ?? []) {
      tests.add(
        e2eKey({
          spec: `tests/${spec.file}`,
          test: [...titles, spec.title].join(' › '),
        }),
      );
    }
    for (const child of suite.suites ?? [])
      walk(child, [...titles, child.title]);
  };
  // The top suite is the file itself; its title is not part of the test title.
  for (const file of report.suites) walk(file, []);
  return tests;
}

const AREA_TITLES: Record<string, string> = {
  access: 'Getting in',
  platform: 'The app as a whole',
  church: 'The Church',
  people: 'People',
  ministries: 'Ministries',
  planning: 'Planning (Cycles and Event templates)',
  schedules: 'Schedules (leaders)',
  serving: 'Serving (everyone, day to day)',
};

/** Lowers a leading capital ("You are" → "you are") but keeps words like "UI". */
function condition(text: string): string {
  return /^[A-Z][a-z]/.test(text)
    ? text[0].toLowerCase() + text.slice(1)
    : text;
}

function coverageText(leaf: Leaf): string {
  const { coverage } = leaf;
  if (coverage === 'harness') return 'needs a harness journey';
  if (coverage === 'not-compared') return `not compared: ${leaf.reason}`;
  return `checked by E2E: \`${coverage.spec}\` › “${coverage.test}”`;
}

/** The owner's review page: every tree in plain words, journey by journey. */
export function renderReview({
  inventory,
  counts,
}: {
  inventory: Inventory;
  counts: CheckResult;
}): string {
  const personaName = new Map(
    inventory.personas.map((persona) => [persona.key, persona.name]),
  );
  const lines: string[] = [
    '# Path inventory: review',
    '',
    'Generated by `bun comparison/src/inventory.ts --review`. Do not edit by hand:',
    'change the journey file in `comparison/inventory/` and generate again.',
    '',
    'Each journey below is a tree of every way it can go. Read each “If …” as a',
    'choice or a situation; the arrow (→) says what happens at the end of that path.',
    'Each path ends with its id and with how it is checked today: by an existing',
    'E2E test, “needs a harness journey” (one will be written for it), or “not compared”',
    'with the reason: a path too hard to reproduce (a transient failure, throttling, a',
    'race) that stays listed but that the harness does not run.',
    '',
    'To review: go journey by journey. Tick its box when the tree matches how the app',
    'works, or comment on the ticket with what is missing or wrong (quote the id).',
    '',
    `**${counts.journeys} journeys · ${counts.leaves} paths · ${counts.e2e} checked by E2E · ${counts.harness} need a harness journey · ${counts.notCompared} not compared**`,
    '',
    '## Who is who',
    '',
    '| Persona | Who | Seed user |',
    '|---|---|---|',
    ...inventory.personas.map(
      (persona) =>
        `| \`${persona.key}\` | ${persona.name} | ${persona.seedUser ?? '— none in the dev seed —'} |`,
    ),
    '',
    '## Journeys',
    '',
    '| Journey | Area | Paths | E2E | Harness | Not compared |',
    '|---|---|---|---|---|---|',
  ];
  const areaOrder = Object.keys(AREA_TITLES);
  const journeys = [...inventory.journeys].sort(
    (a, b) =>
      areaOrder.indexOf(a.area) - areaOrder.indexOf(b.area) ||
      a.journey.localeCompare(b.journey),
  );
  for (const journey of journeys) {
    const leaves = listLeaves(journey);
    const count = (kind: 'harness' | 'not-compared') =>
      leaves.filter((leaf) => leaf.leaf.coverage === kind).length;
    const harness = count('harness');
    const notCompared = count('not-compared');
    lines.push(
      `| [${journey.title}](#${journey.journey}) | ${AREA_TITLES[journey.area] ?? journey.area} | ${leaves.length} | ${leaves.length - harness - notCompared} | ${harness} | ${notCompared} |`,
    );
  }

  const renderNodes = (nodes: InventoryNode[], depth: number) => {
    const indent = '  '.repeat(depth);
    for (const node of nodes) {
      const who = node.personas?.length
        ? ` _(${node.personas.map((key) => personaName.get(key) ?? key).join(', ')})_`
        : '';
      if (node.leaf) {
        lines.push(
          `${indent}- If ${condition(node.when)}${who} → ${node.leaf.outcome}`,
        );
        lines.push(
          `${indent}  <br>\`${node.leaf.id}\` · ${coverageText(node.leaf)}`,
        );
      } else {
        lines.push(`${indent}- If ${condition(node.when)}${who}:`);
        renderNodes(node.branches ?? [], depth + 1);
      }
    }
  };

  let area = '';
  for (const journey of journeys) {
    if (journey.area !== area) {
      area = journey.area;
      lines.push('', `## ${AREA_TITLES[area] ?? area}`);
    }
    lines.push(
      '',
      `<a id="${journey.journey}"></a>`,
      `### ${journey.title}`,
      '',
      journey.approved
        ? `- [x] Approved by the owner on ${journey.approved}`
        : '- [ ] Approved by the owner',
      '',
      journey.summary.trim(),
      '',
      `Screens: ${journey.routes.map((route) => `\`${route}\``).join(', ')}`,
      '',
    );
    renderNodes(journey.tree, 0);
    if (journey.notes?.length) {
      lines.push(
        '',
        '**To confirm:**',
        '',
        ...journey.notes.map((note) => `- ${note}`),
      );
    }
  }
  return `${lines.join('\n')}\n`;
}

if (import.meta.main) {
  const root = path.resolve(import.meta.dir, '..');
  const inventoryDir = path.join(root, 'inventory');
  const inventory = loadInventory(inventoryDir);
  const counts = checkInventory({
    inventory,
    e2eTests: listE2eTests(path.resolve(root, '../apps/web')),
  });
  for (const error of counts.errors) console.error(`✗ ${error}`);
  console.log(
    `journeys ${counts.journeys} · leaves ${counts.leaves} · e2e ${counts.e2e} · harness ${counts.harness} · not-compared ${counts.notCompared}`,
  );
  if (process.argv.includes('--review')) {
    writeFileSync(
      path.join(inventoryDir, 'REVIEW.md'),
      renderReview({ inventory, counts }),
    );
    console.log('wrote inventory/REVIEW.md');
  }
  process.exit(counts.errors.length === 0 ? 0 : 1);
}
