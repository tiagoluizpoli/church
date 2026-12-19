import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

/** The one place that says how a Module that is off gets turned on: the way there for those who may, whom to ask for the others. */
export function ModuleTurnOnHint() {
  // Knowing the Module is off already took a read.
  const { access } = useCallerCapabilities({ onlyWatches: true });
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
        className="font-medium text-foreground underline underline-offset-4 max-md:py-4"
      >
        {m.scheduling_off_open_modules()}
      </Link>
    </p>
  );
}
