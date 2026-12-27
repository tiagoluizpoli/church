import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useMatches } from '@tanstack/react-router';
import { CircleAlert, Lock } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  firstToLockOf,
  useBillingStanding,
  useModuleLock,
  useRefreshWhenPaid,
  useSeesBills,
} from '../billing-standing';
import {
  ATTENTION_ALERT_CLASS,
  ATTENTION_DESCRIPTION_CLASS,
} from './attention-alert';
import { OverduePayButton } from './overdue-pay-button';
import { overdueBannerText } from './overdue-text';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { cn } from '@/lib/utils';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { isSchedulingScreen } from '@/shared/utils/scheduling-screens';

const BILLING_ROUTE_ID = '/app/_active-church/billing';

/** How long the once-only announcement stays in the live region. */
const ANNOUNCEMENT_MS = 5000;

/** The Churches whose read-only line was already announced in this visit. */
const announced = new Set<string>();

/** Page regions that stick inside <main> take the strip's height off their own. */
const STRIP_HEIGHT_VARIABLE = '--app-strip-h';

function useStripHeight() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.setProperty(
        STRIP_HEIGHT_VARIABLE,
        `${element.offsetHeight}px`,
      );
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty(STRIP_HEIGHT_VARIABLE);
    };
  }, []);
  return ref;
}

/** The banner for the manager: the Lock only, naming no bill and no money. */
function managerText({
  locked,
  lockWaiting,
}: ReturnType<typeof useModuleLock>): string | null {
  if (locked) return m.billing_lock_banner_manager_locked();
  return lockWaiting ? m.billing_lock_banner_manager_waiting() : null;
}

/**
 * Under the shell's top bar (spec #1552, section 12): the banner for the
 * Owner and Finance from overdue on, and for who turns Modules on once the
 * Lock applies or waits; for everyone else, the read-only line on a locked
 * Module's screens.
 */
export function LockNotice() {
  const queryClient = useQueryClient();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const { access } = useCallerCapabilities({ onlyWatches: true });
  const seesBills = useSeesBills();
  const managesModules =
    !seesBills &&
    access.can({ permission: 'core:modules.change', record: { churchId } });
  const lock = useModuleLock();
  const standing = useBillingStanding();
  const overdueBills = standing.data?.overdueBills;
  useRefreshWhenPaid({ queryClient, overdueBills, lock });
  const onSchedulingScreen = useMatches({
    select: (matches) =>
      matches.some(({ routeId }) => isSchedulingScreen({ routeId })),
  });
  const onBillingScreen = useMatches({
    select: (matches) =>
      matches.some(({ routeId }) => routeId === BILLING_ROUTE_ID),
  });
  const stripRef = useStripHeight();

  // Money words are only for who may see the bills; an empty answer means paid.
  const bills = overdueBills ?? [];
  const paid = overdueBills !== undefined && bills.length === 0;
  // Faturamento says it all itself, in its own alert.
  const banner = seesBills
    ? paid || onBillingScreen
      ? null
      : overdueBannerText({
          ...lock,
          nothingToLock: standing.data?.nothingToLock ?? false,
          bill: firstToLockOf(bills),
        })
    : managesModules
      ? managerText(lock)
      : null;
  const [oldest] = bills;
  const showsLine =
    !seesBills && !managesModules && lock.locked && onSchedulingScreen;

  const readOnlyLine = m.billing_lock_read_only_line({
    module: m.nav_group_volunteer_scheduling(),
  });

  const [announcement, setAnnouncement] = useState('');
  useEffect(() => {
    if (!showsLine || announced.has(churchId)) return;
    announced.add(churchId);
    setAnnouncement(readOnlyLine);
    const timer = setTimeout(() => setAnnouncement(''), ANNOUNCEMENT_MS);
    return () => clearTimeout(timer);
  }, [showsLine, churchId, readOnlyLine]);

  return (
    <div ref={stripRef} className="shrink-0">
      {/* Stays mounted, so the banner's text is announced when it appears. */}
      <div role="status" data-testid="lock-banner-region">
        {banner ? (
          <div
            className="px-(--workspace-pad-x) pt-(--workspace-gap)"
            data-testid="lock-banner"
          >
            <Alert role="none" className={ATTENTION_ALERT_CLASS}>
              <CircleAlert aria-hidden />
              <AlertDescription
                className={cn(
                  'flex flex-wrap items-center justify-between gap-2',
                  ATTENTION_DESCRIPTION_CLASS,
                )}
              >
                <p className="min-w-0 flex-1 basis-60">{banner}</p>
                {seesBills ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    {/* Every late Bill, what being late does and the dates. */}
                    <Link
                      to="/app/billing"
                      className="inline-flex min-h-11 items-center font-medium md:min-h-0"
                    >
                      {m.billing_profile_alert_open()}
                    </Link>
                    {oldest ? <OverduePayButton bill={oldest} /> : null}
                  </div>
                ) : null}
              </AlertDescription>
            </Alert>
          </div>
        ) : null}
      </div>
      {showsLine ? (
        <div
          className="px-(--workspace-pad-x) pt-(--workspace-gap)"
          data-testid="read-only-line"
        >
          {/* The hidden region below announces it once. */}
          <Alert role="none">
            <Lock aria-hidden />
            <AlertDescription className="text-sm">
              {readOnlyLine}
            </AlertDescription>
          </Alert>
        </div>
      ) : null}
      <div role="status" className="sr-only">
        {announcement}
      </div>
    </div>
  );
}
