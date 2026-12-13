import {
  allowed,
  defineRowGroup,
  denied,
} from '@/tests/http/authorization-matrix/matrix';
import {
  findSchedulingTargets,
  type SchedulingTargets,
} from '@/tests/http/authorization-matrix/scheduling-targets';

/** Kids' Events and the schedule builder's read of one. */
export const eventsRows = defineRowGroup<SchedulingTargets>({
  name: 'events',
  targets: findSchedulingTargets,
  operations: [
    {
      method: 'GET',
      route: '/api/v1/events/',
      operationId: 'listEvents',
      target: "Kids' Events",
      request: ({ kidsId }) => ({ query: { ministryId: kidsId } }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/events/schedule-builder',
      operationId: 'getScheduleBuilderData',
      target: "the published Cycle's Event Rafael serves, for Kids",
      request: ({ publishedEventId, kidsId }) => ({
        query: { eventId: publishedEventId, ministryId: kidsId },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
  ],
});
