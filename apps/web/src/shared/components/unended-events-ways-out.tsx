import { m } from '@church/i18n/messages';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

/** While Scheduling is off: what to do about Events that still block a change. Only who may change the calendar cancels one. */
export function UnendedEventsWaysOut() {
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const cancelsEvents = access.can({
    permission: 'core:calendar.change',
    record: { churchId },
  });
  return (
    <p>
      {cancelsEvents
        ? m.unended_events_wait_or_cancel()
        : m.unended_events_wait_or_ask()}
    </p>
  );
}
