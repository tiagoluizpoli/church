import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

/** The access was just read to know the Module is off: never read it again for this line. */
const ONLY_WATCHES = 0;

/** The one place that says how a Module that is off gets turned on: the way there for those who may, whom to ask for the others. */
export function ModuleTurnOnHint() {
  const { access } = useCallerCapabilities({
    refetchInterval: ONLY_WATCHES,
  });
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const canTurnOn = access.can({
    permission: 'core:modules.change',
    record: { churchId },
  });
  if (!canTurnOn) {
    return (
      <p className="text-balance text-muted-foreground">
        {m.scheduling_off_ask_admin()}
      </p>
    );
  }
  return (
    <p className="text-balance text-muted-foreground">
      {m.scheduling_off_turn_on()}{' '}
      <Link
        to="/app/modules"
        className="font-medium text-foreground underline underline-offset-4 max-md:inline-flex max-md:min-h-11 max-md:items-center"
      >
        {m.scheduling_off_open_modules()}
      </Link>
    </p>
  );
}
