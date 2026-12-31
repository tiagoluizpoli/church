import {
  allowed,
  defineRowGroup,
  denied,
} from '@/tests/http/authorization-matrix/matrix';
import {
  findSchedulingTargets,
  type SchedulingTargets,
} from '@/tests/http/authorization-matrix/scheduling-targets';

const EXPORT = '/api/v1/export/ministries/{ministryId}/cycles/{cycleId}';

function params({ kidsId, publishedCycleId }: SchedulingTargets) {
  return { ministryId: kidsId, cycleId: publishedCycleId };
}

/** Exporting Kids' published schedule: its data, a PDF and a PNG preview. */
export const scheduleExportRows = defineRowGroup<SchedulingTargets>({
  name: 'schedule export',
  targets: findSchedulingTargets,
  operations: [
    {
      method: 'GET',
      route: `${EXPORT}/data`,
      operationId: 'getScheduleExportData',
      target: "Kids' published Cycle",
      request: (targets) => ({ params: params(targets) }),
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
      method: 'GET',
      route: `${EXPORT}/file`,
      operationId: 'getScheduleExportFile',
      target: "Kids' published Cycle, as a PDF",
      request: (targets) => ({
        params: params(targets),
        query: { format: 'pdf' },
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
    {
      method: 'GET',
      route: `${EXPORT}/preview`,
      operationId: 'getScheduleExportPreview',
      target: "Kids' published Cycle, as a PNG",
      request: (targets) => ({
        params: params(targets),
        query: { format: 'png' },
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
