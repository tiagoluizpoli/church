import type { ValidationPlan } from '../../validation/affected-plan';

export function makePlan(overrides: Partial<ValidationPlan>): ValidationPlan {
  return {
    e2eSpecPaths: [],
    ignoredPaths: [],
    journeyImpactAcknowledgements: [],
    journeySelectionReasons: [],
    lintPaths: [],
    missingJourneyMappings: [],
    requiresFullE2e: false,
    seedImpact: {
      acknowledgements: [],
      changes: [],
      contractsSelected: false,
      decision: 'not-applicable',
    },
    testLayerSelectionReasons: [],
    testLayers: [],
    testTargets: [],
    toolingTestPaths: [],
    workspaceNames: [],
    workspaceSelectionReasons: [],
    ...overrides,
  };
}
