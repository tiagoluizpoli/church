import { isDeepStrictEqual } from 'node:util';
import { type E2eImportGraph, selectSpecsReaching } from './e2e-import-graph';
import { CRITICAL_SMOKE_SPEC_PATHS, JOURNEY_MAP } from './journey-map';
import {
  isJourneyMappablePath,
  isProductionSourcePath,
} from './production-path';
import {
  assessSeedImpact,
  SEED_CONTRACT_TARGETS,
  type SeedImpact,
} from './seed-impact';

export type TestLayer = 'test:unit' | 'test:integration';

export interface ClassifyChangesInput {
  changedPaths: string[];
  /**
   * Root `package.json` differs from the base only by newly added `scripts`
   * entries (see `isScriptsOnlyAddition`). It then stays a tooling-test input
   * but is not root infrastructure, so it selects no workspace layers.
   */
  packageJsonScriptsOnlyAddition?: boolean;
  /**
   * The daily gate (task-branch to develop) never requires the full E2E
   * suite — per #210's Implementation Decisions, only a develop-to-master
   * release gate does, and only once #121 is repeatedly green. Set this for
   * that gate's invocation so a change to shared E2E infrastructure (e.g.
   * playwright.config.ts) still selects its normal mapped/critical-journey
   * specs, but never escalates to the full suite.
   */
  dailyGate?: boolean;
  /**
   * Changed paths that no longer exist in the working tree. A deletion keeps
   * its workspace in scope (typecheck and tests still run) but there is no
   * file left to test, and an unmapped deletion has no journey to fall back
   * on: whatever imported it changed in the same diff and carries its own
   * mapping.
   */
  deletedPaths?: string[];
  e2eSpecPaths?: string[];
  /** Web test file imports, so a changed fixture selects the specs reaching it. */
  e2eImportGraph?: E2eImportGraph;
  /** Reasons from `Journey-Impact` trailers: a pure refactor skips journeys. */
  journeyImpactAcknowledgements?: string[];
  /**
   * Reasons from `Seed-Impact: none - <reason>` commit trailers or
   * `--no-seed-impact`: the explicit decision that a seed-relevant change
   * needs no seed update.
   */
  seedImpactAcknowledgements?: string[];
  /**
   * `turbo.json` differs from the base only in one package's own task entries
   * (see `readTurboNarrowing`). It then stays a tooling-test input but selects
   * that package alone, without its dependents, if the package has a test
   * layer; one without stays root infrastructure.
   */
  turboNarrowing?: TurboNarrowing;
}

export interface TurboNarrowing {
  /** The differing `<package>#<task>` entries, sorted. */
  taskNames: string[];
  workspaceName: string;
}

export interface ValidationPlan {
  /** Changed paths with no file left, sorted. */
  deletedPaths?: string[];
  e2eSpecPaths: string[];
  /** Changed paths that selected no browser journey, sorted. */
  ignoredPaths: string[];
  /** Non-blank `Journey-Impact` reasons; any one skips the selected journeys. */
  journeyImpactAcknowledgements: string[];
  journeySelectionReasons: JourneySelectionReason[];
  lintPaths: string[];
  missingJourneyMappings: string[];
  requiresFullE2e: boolean;
  seedImpact: SeedImpact;
  testLayerSelectionReasons: TestLayerSelectionReason[];
  testLayers: TestLayer[];
  testTargets: TestTarget[];
  /** Changed paths that selected the tooling tests, sorted. Empty = step skipped. */
  toolingTestPaths: string[];
  /** Set when a one-package `turbo.json` change selected that package alone. */
  turboNarrowing?: TurboNarrowing;
  /** A one-package change not narrowed: the package has no test layer. */
  turboNarrowingRefused?: TurboNarrowing;
  workspaceNames: string[];
  workspaceSelectionReasons: WorkspaceSelectionReason[];
}

/**
 * Why a browser journey spec was selected. `changedPath` is null for an
 * explicitly requested spec (--e2e) or a critical-smoke-fallback entry, since
 * those aren't tied to one specific mapping hit.
 */
export interface JourneySelectionReason {
  changedPath: string | null;
  detail:
    | 'critical-smoke-fallback'
    | 'explicit'
    | `fixture:${string}`
    | `mapped:${string}`;
  specPath: string;
}

export interface WorkspaceSelectionReason {
  changedPath: string;
  detail:
    | 'direct'
    | 'root-infrastructure'
    | 'turbo-package-task'
    | `dependent-of:${string}`;
  workspaceName: string;
}

/**
 * Why a test layer was selected for a workspace, mirroring
 * `WorkspaceSelectionReason`'s detail values — a test layer is only ever
 * selected because its workspace was selected for that same reason.
 */
export interface TestLayerSelectionReason {
  changedPath: string;
  detail:
    | 'direct'
    | 'root-infrastructure'
    | 'turbo-package-task'
    | `dependent-of:${string}`
    | `seed-contract:${string}`;
  testLayer: TestLayer;
  workspaceName: string;
}

export interface TestTarget {
  testLayer: TestLayer;
  testPath: string;
  workspaceName: string;
}

interface Workspace {
  name: string;
  path: string;
}

interface AddTestLayersInput {
  testLayers: Set<TestLayer>;
  workspaceName: string;
}

interface GetTestLayersForWorkspaceInput {
  workspaceName: string;
}

interface PushTestLayerSelectionReasonsInput {
  changedPath: string;
  detail: TestLayerSelectionReason['detail'];
  testLayerSelectionReasons: TestLayerSelectionReason[];
  testLayers: TestLayer[];
  workspaceName: string;
}

interface AddWorkspaceAndDependentsInput {
  changedPath: string;
  testLayerSelectionReasons: TestLayerSelectionReason[];
  workspaceName: string;
  workspaceNames: Set<string>;
  workspaceSelectionReasons: WorkspaceSelectionReason[];
}

interface GetTestLayerInput {
  changedPath: string;
  workspaceName: string;
}

interface GetTestTargetInput {
  changedPath: string;
  workspace: Workspace;
}

export const WORKSPACES: Workspace[] = [
  { name: '@church/server', path: 'apps/server/' },
  { name: '@church/web', path: 'apps/web/' },
  { name: '@church/auth', path: 'packages/auth/' },
  { name: '@lunalabs/building-blocks', path: 'libs/building-blocks/' },
  { name: '@lunalabs/email', path: 'libs/email/' },
  { name: '@church/db', path: 'packages/db/' },
  { name: '@church/env', path: 'packages/env/' },
  { name: '@church/config', path: 'packages/config/' },
  { name: '@church/app-config', path: 'packages/app-config/' },
  { name: '@church/domain-rules', path: 'packages/domain-rules/' },
  { name: '@lunalabs/time', path: 'libs/time/' },
  { name: '@lunalabs/file-storage', path: 'libs/file-storage/' },
  { name: '@lunalabs/document-rendering', path: 'libs/document-rendering/' },
  { name: '@lunalabs/notifications', path: 'libs/notifications/' },
  { name: '@lunalabs/timed-work', path: 'libs/timed-work/' },
  { name: '@lunalabs/permissions', path: 'libs/permissions/' },
];

export const DEPENDENTS: Record<string, string[]> = {
  '@church/app-config': ['@church/server', '@church/web'],
  '@church/auth': ['@church/server'],
  '@church/config': [
    '@church/app-config',
    '@church/domain-rules',
    '@church/auth',
    '@lunalabs/building-blocks',
    '@church/db',
    '@church/env',
    '@lunalabs/time',
    '@church/server',
    '@church/web',
  ],
  '@lunalabs/building-blocks': [
    '@church/server',
    '@lunalabs/document-rendering',
    '@lunalabs/email',
    '@lunalabs/notifications',
    '@lunalabs/permissions',
  ],
  '@lunalabs/document-rendering': ['@church/server'],
  '@lunalabs/email': ['@church/server', '@lunalabs/notifications'],
  '@lunalabs/file-storage': ['@church/server', '@lunalabs/document-rendering'],
  '@lunalabs/notifications': ['@church/server'],
  '@lunalabs/timed-work': ['@church/server', '@lunalabs/notifications'],
  '@lunalabs/permissions': ['@church/server', '@church/web'],
  '@lunalabs/time': [
    '@church/auth',
    '@church/db',
    '@church/domain-rules',
    '@church/server',
    '@church/web',
    '@lunalabs/notifications',
    '@lunalabs/timed-work',
  ],
  '@church/db': ['@church/auth', '@church/server'],
  '@church/domain-rules': ['@church/db', '@church/server', '@church/web'],
  '@church/env': [
    '@church/auth',
    '@church/db',
    '@church/server',
    '@church/web',
  ],
  '@church/server': [],
  '@church/web': [],
};

const FULL_E2E_PATHS = new Set([
  'apps/web/playwright.config.ts',
  'apps/web/tests/global-setup.ts',
  'apps/web/tests/global-teardown.ts',
  // What global setup loads before any worker starts: the suite's shared
  // personas and the E2E database reset. A regression fails every spec.
  'apps/server/seeds/e2e/recipes/shared-personas.ts',
  'apps/server/seeds/e2e/reset-e2e-database.ts',
  'apps/web/tests/fixtures/shared-personas.ts',
  'packages/db/src/e2e-database-reset.ts',
  // The E2E database target: which database every E2E process (server,
  // seed, invitation minting and redemption) resolves and refuses. A
  // regression breaks any journey, and #203 makes the redemption journeys
  // the story gate for it; the daily gate's critical smoke set runs them.
  'packages/db/src/database-target-resolver.ts',
  'packages/db/src/e2e-database-url.ts',
  'packages/db/src/purpose-database-url-guard.ts',
  'tooling/env/e2e-environment.ts',
  'tooling/env/e2e-local-lifecycle.ts',
  'tooling/env/e2e-process-preflight.ts',
]);

const ROOT_INFRASTRUCTURE_PATHS = new Set([
  'bun.lock',
  'package.json',
  'turbo.json',
  'tsconfig.json',
]);

/** True when `head` is `base` plus new `scripts` entries and nothing else. */
export function isScriptsOnlyAddition({
  base,
  head,
}: {
  base: string;
  head: string;
}): boolean {
  try {
    const { scripts: baseScripts = {}, ...baseRest } = JSON.parse(base);
    const { scripts: headScripts = {}, ...headRest } = JSON.parse(head);
    return (
      JSON.stringify(baseRest) === JSON.stringify(headRest) &&
      Object.entries(baseScripts).every(
        ([name, command]) => headScripts[name] === command,
      )
    );
  } catch {
    return false;
  }
}

interface ReadTurboNarrowingInput {
  base: string;
  head: string;
}

/**
 * The one package whose `<package>#<task>` entries hold every difference
 * between two `turbo.json` files. Undefined for anything else: a global key, a
 * generic task, two packages, a package the plan cannot select, no difference
 * in any task, or a file that does not parse.
 */
export function readTurboNarrowing({
  base,
  head,
}: ReadTurboNarrowingInput): TurboNarrowing | undefined {
  try {
    const { tasks: baseTasks = {}, ...baseRest } = JSON.parse(base);
    const { tasks: headTasks = {}, ...headRest } = JSON.parse(head);
    if (!isDeepStrictEqual(baseRest, headRest)) return undefined;

    const allTaskNames = Object.keys({ ...baseTasks, ...headTasks });
    const taskNames = allTaskNames
      .filter((name) => !isDeepStrictEqual(baseTasks[name], headTasks[name]))
      .sort();
    const workspace = WORKSPACES.find(({ name }) =>
      taskNames[0]?.startsWith(`${name}#`),
    );
    if (!workspace) return undefined;

    const prefix = `${workspace.name}#`;
    return taskNames.every((name) => name.startsWith(prefix))
      ? { taskNames, workspaceName: workspace.name }
      : undefined;
  } catch {
    return undefined;
  }
}

const TEST_LAYERS: TestLayer[] = ['test:unit', 'test:integration'];

export function classifyChanges({
  changedPaths,
  dailyGate = false,
  deletedPaths = [],
  e2eImportGraph = {},
  e2eSpecPaths = [],
  journeyImpactAcknowledgements = [],
  packageJsonScriptsOnlyAddition = false,
  seedImpactAcknowledgements = [],
  turboNarrowing,
}: ClassifyChangesInput): ValidationPlan {
  const deletedPathSet = new Set(deletedPaths);
  // Narrowing to a package with no test layer would run no tests at all.
  const runsTests =
    turboNarrowing !== undefined &&
    getTestLayersForWorkspace(turboNarrowing).length > 0;
  const narrowed = runsTests ? turboNarrowing : undefined;
  const workspaceNames = new Set<string>();
  const testLayers = new Set<TestLayer>();
  let testTargets: TestTarget[] = [];
  const testTargetPaths = new Set<string>();
  const selectedE2eSpecPaths = new Set(e2eSpecPaths);
  const missingJourneyMappings = new Set<string>();
  const workspaceSelectionReasons: WorkspaceSelectionReason[] = [];
  const testLayerSelectionReasons: TestLayerSelectionReason[] = [];
  const journeySelectionReasons: JourneySelectionReason[] = e2eSpecPaths.map(
    (specPath) => ({ changedPath: null, detail: 'explicit', specPath }),
  );
  const toolingTestPaths = new Set<string>();
  let requiresFullE2e = false;
  let hasUnmappedProductionChange = false;
  const sharedE2ePaths = new Set<string>();

  for (const changedPath of [...changedPaths, ...deletedPaths]) {
    if (
      changedPath.startsWith('tooling/') ||
      ROOT_INFRASTRUCTURE_PATHS.has(changedPath)
    ) {
      toolingTestPaths.add(changedPath);
    }
  }

  for (const changedPath of changedPaths) {
    if (changedPath === 'turbo.json' && narrowed) {
      const { workspaceName } = narrowed;
      workspaceNames.add(workspaceName);
      workspaceSelectionReasons.push({
        changedPath,
        detail: 'turbo-package-task',
        workspaceName,
      });
      pushTestLayerSelectionReasons({
        changedPath,
        detail: 'turbo-package-task',
        testLayerSelectionReasons,
        testLayers: getTestLayersForWorkspace({ workspaceName }),
        workspaceName,
      });
      continue;
    }

    if (
      ROOT_INFRASTRUCTURE_PATHS.has(changedPath) &&
      !(changedPath === 'package.json' && packageJsonScriptsOnlyAddition)
    ) {
      for (const workspace of WORKSPACES) {
        workspaceNames.add(workspace.name);
        workspaceSelectionReasons.push({
          changedPath,
          detail: 'root-infrastructure',
          workspaceName: workspace.name,
        });
        pushTestLayerSelectionReasons({
          changedPath,
          detail: 'root-infrastructure',
          testLayerSelectionReasons,
          testLayers: TEST_LAYERS,
          workspaceName: workspace.name,
        });
      }
      testLayers.add('test:unit');
      testLayers.add('test:integration');
      continue;
    }

    const isSharedE2eInfrastructure = FULL_E2E_PATHS.has(changedPath);
    if (isSharedE2eInfrastructure) {
      sharedE2ePaths.add(changedPath);
      if (dailyGate) {
        // Daily gate never escalates to the full suite, but a shared
        // E2E-infrastructure change still needs *some* E2E coverage — the
        // critical smoke set stands in for "its normal mapped run" here,
        // same as an unmapped production change.
        hasUnmappedProductionChange = true;
      } else {
        requiresFullE2e = true;
      }
    }

    if (
      !isSharedE2eInfrastructure &&
      !deletedPathSet.has(changedPath) &&
      changedPath.startsWith('apps/web/tests/') &&
      !changedPath.includes('.test.')
    ) {
      for (const specPath of selectSpecsReaching({
        changedPath,
        graph: e2eImportGraph,
      })) {
        selectedE2eSpecPaths.add(specPath);
        journeySelectionReasons.push({
          changedPath,
          detail: `fixture:${changedPath}`,
          specPath,
        });
      }
    }

    const workspace = WORKSPACES.find(({ path }) =>
      changedPath.startsWith(path),
    );
    if (!workspace) continue;

    const isDeleted = deletedPathSet.has(changedPath);
    const testTarget = isDeleted
      ? null
      : getTestTarget({ changedPath, workspace });
    if (testTarget) {
      testTargets.push(testTarget);
      testTargetPaths.add(changedPath);
    }

    addWorkspaceAndDependents({
      changedPath,
      testLayerSelectionReasons,
      workspaceName: workspace.name,
      workspaceNames,
      workspaceSelectionReasons,
    });

    if (!isSharedE2eInfrastructure && isJourneyMappablePath({ changedPath })) {
      const journeyMappings = JOURNEY_MAP.filter(({ sourcePathPrefix }) =>
        changedPath.startsWith(sourcePathPrefix),
      );
      if (journeyMappings.length > 0) {
        for (const { sourcePathPrefix, specPaths } of journeyMappings) {
          for (const specPath of specPaths) {
            selectedE2eSpecPaths.add(specPath);
            journeySelectionReasons.push({
              changedPath,
              detail: `mapped:${sourcePathPrefix}`,
              specPath,
            });
          }
        }
      } else if (!isDeleted && isProductionSourcePath({ changedPath })) {
        hasUnmappedProductionChange = true;
        missingJourneyMappings.add(changedPath);
      }
    }
  }

  if (hasUnmappedProductionChange) {
    for (const specPath of CRITICAL_SMOKE_SPEC_PATHS) {
      selectedE2eSpecPaths.add(specPath);
      journeySelectionReasons.push({
        changedPath: null,
        detail: 'critical-smoke-fallback',
        specPath,
      });
    }
  }

  const journeyPaths = new Set([
    ...sharedE2ePaths,
    ...missingJourneyMappings,
    ...journeySelectionReasons.map(({ changedPath }) => changedPath),
  ]);
  const ignoredPaths = [...new Set([...changedPaths, ...deletedPaths])]
    .filter((changedPath) => !journeyPaths.has(changedPath))
    .sort();

  const journeyAcknowledgements = journeyImpactAcknowledgements
    .map((reason) => reason.trim())
    .filter((reason) => reason.length > 0);
  const skipsJourneys = journeyAcknowledgements.length > 0;
  if (skipsJourneys) {
    selectedE2eSpecPaths.clear();
    for (const specPath of e2eSpecPaths) selectedE2eSpecPaths.add(specPath);
    missingJourneyMappings.clear();
    requiresFullE2e = false;
  }

  // A workspace stays narrowed only when its changed test files alone selected it.
  const wholeLayerWorkspaces = new Set(
    workspaceSelectionReasons
      .filter(
        ({ changedPath, detail }) =>
          detail !== 'direct' || !testTargetPaths.has(changedPath),
      )
      .map(({ workspaceName }) => workspaceName),
  );
  testTargets = testTargets.filter(
    ({ workspaceName }) => !wholeLayerWorkspaces.has(workspaceName),
  );

  for (const workspaceName of workspaceNames) {
    addTestLayers({ testLayers, workspaceName });
  }

  const seedImpact = assessSeedImpact({
    acknowledgements: seedImpactAcknowledgements,
    changedPaths,
  });
  if (seedImpact.contractsSelected) {
    selectSeedContracts({
      seedImpact,
      testLayerSelectionReasons,
      testTargets,
      workspaceNames,
    });
  }

  return {
    deletedPaths: [...deletedPathSet].sort(),
    e2eSpecPaths: [...selectedE2eSpecPaths].sort(),
    ignoredPaths,
    journeyImpactAcknowledgements: journeyAcknowledgements,
    journeySelectionReasons: skipsJourneys
      ? journeySelectionReasons.filter(({ detail }) => detail === 'explicit')
      : journeySelectionReasons,
    lintPaths: changedPaths.filter(isLintablePath),
    missingJourneyMappings: [...missingJourneyMappings].sort(),
    requiresFullE2e,
    seedImpact,
    testLayerSelectionReasons,
    testLayers: TEST_LAYERS.filter((testLayer) => testLayers.has(testLayer)),
    testTargets,
    toolingTestPaths: [...toolingTestPaths].sort(),
    turboNarrowing: narrowed,
    turboNarrowingRefused: runsTests ? undefined : turboNarrowing,
    workspaceNames: [...workspaceNames].sort(),
    workspaceSelectionReasons,
  };
}

interface SelectSeedContractsInput {
  seedImpact: SeedImpact;
  testLayerSelectionReasons: TestLayerSelectionReason[];
  testTargets: TestTarget[];
  workspaceNames: Set<string>;
}

/**
 * A workspace layer with no targeted test file already runs everything,
 * seed contracts included. One narrowed to changed test files would skip
 * them, so the contracts join its targets.
 */
function selectSeedContracts({
  seedImpact,
  testLayerSelectionReasons,
  testTargets,
  workspaceNames,
}: SelectSeedContractsInput): void {
  for (const contract of SEED_CONTRACT_TARGETS) {
    if (!workspaceNames.has(contract.workspaceName)) continue;
    const isNarrowed = testTargets.some(
      ({ testLayer, workspaceName }) =>
        testLayer === contract.testLayer &&
        workspaceName === contract.workspaceName,
    );
    const isListed = testTargets.some(
      ({ testLayer, testPath, workspaceName }) =>
        testLayer === contract.testLayer &&
        testPath === contract.testPath &&
        workspaceName === contract.workspaceName,
    );
    if (isNarrowed && !isListed) testTargets.push({ ...contract });
  }

  for (const { area, changedPath } of seedImpact.changes) {
    testLayerSelectionReasons.push({
      changedPath,
      detail: `seed-contract:${area}`,
      testLayer: 'test:integration',
      workspaceName: '@church/server',
    });
  }
}

function addWorkspaceAndDependents({
  changedPath,
  testLayerSelectionReasons,
  workspaceName,
  workspaceNames,
  workspaceSelectionReasons,
}: AddWorkspaceAndDependentsInput): void {
  workspaceNames.add(workspaceName);
  workspaceSelectionReasons.push({
    changedPath,
    detail: 'direct',
    workspaceName,
  });
  pushTestLayerSelectionReasons({
    changedPath,
    detail: 'direct',
    testLayerSelectionReasons,
    testLayers: getTestLayersForWorkspace({ workspaceName }),
    workspaceName,
  });

  for (const dependent of DEPENDENTS[workspaceName] ?? []) {
    workspaceNames.add(dependent);
    workspaceSelectionReasons.push({
      changedPath,
      detail: `dependent-of:${workspaceName}`,
      workspaceName: dependent,
    });
    pushTestLayerSelectionReasons({
      changedPath,
      detail: `dependent-of:${workspaceName}`,
      testLayerSelectionReasons,
      testLayers: getTestLayersForWorkspace({ workspaceName: dependent }),
      workspaceName: dependent,
    });
  }
}

function pushTestLayerSelectionReasons({
  changedPath,
  detail,
  testLayerSelectionReasons,
  testLayers,
  workspaceName,
}: PushTestLayerSelectionReasonsInput): void {
  for (const testLayer of testLayers) {
    testLayerSelectionReasons.push({
      changedPath,
      detail,
      testLayer,
      workspaceName,
    });
  }
}

function getTestLayersForWorkspace({
  workspaceName,
}: GetTestLayersForWorkspaceInput): TestLayer[] {
  if (
    workspaceName === '@lunalabs/building-blocks' ||
    workspaceName === '@lunalabs/email' ||
    workspaceName === '@lunalabs/notifications' ||
    workspaceName === '@lunalabs/timed-work' ||
    workspaceName === '@lunalabs/permissions' ||
    workspaceName === '@church/app-config' ||
    workspaceName === '@church/domain-rules' ||
    workspaceName === '@church/web'
  ) {
    return ['test:unit'];
  }

  if (
    workspaceName === '@church/auth' ||
    workspaceName === '@church/db' ||
    workspaceName === '@lunalabs/document-rendering'
  ) {
    return ['test:integration'];
  }

  if (
    workspaceName === '@church/server' ||
    workspaceName === '@lunalabs/file-storage'
  ) {
    return ['test:unit', 'test:integration'];
  }

  return [];
}

function addTestLayers({
  testLayers,
  workspaceName,
}: AddTestLayersInput): void {
  for (const testLayer of getTestLayersForWorkspace({ workspaceName })) {
    testLayers.add(testLayer);
  }
}

function isLintablePath(path: string): boolean {
  return /\.(?:cjs|cts|js|json|jsonc|jsx|mjs|mts|ts|tsx)$/.test(path);
}

function getTestTarget({
  changedPath,
  workspace,
}: GetTestTargetInput): TestTarget | null {
  const testLayer = getTestLayer({
    changedPath,
    workspaceName: workspace.name,
  });
  if (!testLayer) return null;

  return {
    testLayer,
    testPath: changedPath.slice(workspace.path.length),
    workspaceName: workspace.name,
  };
}

function getTestLayer({
  changedPath,
  workspaceName,
}: GetTestLayerInput): TestLayer | null {
  if (!changedPath.includes('.test.')) return null;

  if (workspaceName === '@church/web') {
    return changedPath.includes('.integration.test.')
      ? 'test:integration'
      : 'test:unit';
  }

  if (workspaceName === '@church/server') {
    return changedPath.includes('/tests/behavior/') ||
      changedPath.includes('/tests/http/') ||
      changedPath.includes('/tests/integration/') ||
      changedPath.includes('/tests/tenancy/') ||
      changedPath.includes('/tests/transfer/') ||
      // The seed contracts load real recipes into PostgreSQL; only the pure
      // `.unit.test.ts` calculations beside them run in the unit project.
      (changedPath.includes('/tests/seeds/') &&
        !changedPath.includes('.unit.test.')) ||
      changedPath.includes('.integration.test.')
      ? 'test:integration'
      : 'test:unit';
  }

  if (
    workspaceName === '@lunalabs/building-blocks' ||
    workspaceName === '@lunalabs/email' ||
    workspaceName === '@lunalabs/notifications' ||
    workspaceName === '@lunalabs/timed-work' ||
    workspaceName === '@lunalabs/permissions'
  ) {
    return 'test:unit';
  }
  if (workspaceName === '@lunalabs/file-storage') {
    return changedPath.includes('.integration.test.')
      ? 'test:integration'
      : 'test:unit';
  }
  if (
    workspaceName === '@church/auth' ||
    workspaceName === '@church/db' ||
    workspaceName === '@lunalabs/document-rendering'
  ) {
    return 'test:integration';
  }

  return null;
}
