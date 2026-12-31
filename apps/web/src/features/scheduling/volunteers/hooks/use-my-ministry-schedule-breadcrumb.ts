import { useQuery } from '@tanstack/react-query';
import { useLocation, useParams } from '@tanstack/react-router';
import { myMinistryScheduleKey } from '../components/my-ministry-schedule-page';
import { fetchMinistrySchedule } from '../lib/ministry-schedule-read';
import type { GetMinistrySchedule200 } from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';

interface Crumb {
  segment: string;
  label: string | null;
}

/**
 * "Kids · Outubro 2026" on the cycle segment, the page itself; ministry hidden.
 * Observes the page's authorized read; never fetches just to name a crumb.
 */
export function useMyMinistryScheduleBreadcrumb(): Crumb[] {
  const { ministryId = '', cycleId = '' } = useParams({ strict: false });
  const { pathname } = useLocation();
  const { churchId = null, userId = null } = useCallerCapabilitiesScope() ?? {};
  const query = useQuery<GetMinistrySchedule200>({
    queryKey: myMinistryScheduleKey({ ministryId, cycleId }),
    // Same fn as the page, disabled: a skipToken here would replace the page's
    // fn on the shared query and make its refetch fail.
    queryFn: () =>
      fetchMinistrySchedule({
        ministryId,
        cycleId,
        scope: churchId && userId ? { userId, churchId } : null,
      }),
    meta: { showsOwnError: true },
    enabled: false,
  });
  // The same params name other routes' Ministry and Cycle crumbs.
  if (!pathname.startsWith('/app/my-schedule/') || !ministryId || !cycleId) {
    return [];
  }
  const schedule = query.isError ? undefined : query.data;
  return [
    // The ministry segment alone matches the shift route (a 404), so it stays hidden.
    { segment: ministryId, label: null },
    {
      segment: cycleId,
      label: schedule?.published
        ? `${schedule.ministryName} · ${schedule.cycleName}`
        : null,
    },
  ];
}
