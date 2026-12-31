import {
  allowed,
  defineRowGroup,
  denied,
} from '@/tests/http/authorization-matrix/matrix';
import {
  findSchedulingTargets,
  type SchedulingTargets,
} from '@/tests/http/authorization-matrix/scheduling-targets';

/** Kids' Usual Setup. */
export const usualSetupRows = defineRowGroup<SchedulingTargets>({
  name: 'usual setup',
  targets: findSchedulingTargets,
  operations: [
    {
      method: 'GET',
      route: '/api/v1/ministries/{ministryId}/usual-setup/',
      operationId: 'listUsualSetup',
      target: "Kids' Usual Setup",
      request: ({ kidsId }) => ({ params: { ministryId: kidsId } }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'PUT',
      route:
        '/api/v1/ministries/{ministryId}/usual-setup/{sourceTemplateTimeBlockId}',
      operationId: 'saveUsualSetupBlock',
      target: "Kids in Culto de Domingo's first time block, not serving",
      request: ({ kidsId, templateTimeBlockId }) => ({
        params: {
          ministryId: kidsId,
          sourceTemplateTimeBlockId: templateTimeBlockId,
        },
        body: {
          serves: false,
          shiftSplit: { kind: 'equal', count: 1 },
          headcounts: [],
        },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
  ],
});
