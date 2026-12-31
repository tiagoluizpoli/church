import {
  allowed,
  defineRowGroup,
  denied,
} from '@/tests/http/authorization-matrix/matrix';
import {
  findSchedulingTargets,
  type SchedulingTargets,
} from '@/tests/http/authorization-matrix/scheduling-targets';

/** Kids' Event Groups. */
export const eventGroupsRows = defineRowGroup<SchedulingTargets>({
  name: 'event groups',
  targets: findSchedulingTargets,
  operations: [
    {
      method: 'GET',
      route: '/api/v1/ministries/{ministryId}/event-groups/',
      operationId: 'getEventGroups',
      target: "Kids' Event Groups",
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
      route: '/api/v1/ministries/{ministryId}/event-groups/',
      operationId: 'saveEventGroups',
      target: 'Kids, Culto de Quarta grouped on its own',
      request: ({ kidsId, templateId }) => ({
        params: { ministryId: kidsId },
        body: {
          groups: [{ name: 'Quartas', templateIds: [templateId] }],
          catchAllName: null,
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
