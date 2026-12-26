import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { useMayTurnModulesOn } from '@/shared/hooks/use-may-turn-modules-on';

interface ModuleTurnOnHintProps {
  /** Off where the caller shows its own button to Módulos. */
  linked?: boolean;
}

/** The one place that says how a Module that is off gets turned on: the way there for those who may, whom to ask for the others. */
export function ModuleTurnOnHint({ linked = true }: ModuleTurnOnHintProps) {
  const canTurnOn = useMayTurnModulesOn();
  if (!canTurnOn) {
    return (
      <p className="text-balance text-muted-foreground">
        {m.scheduling_off_ask_admin()}
      </p>
    );
  }
  return (
    <p className="text-balance text-muted-foreground">
      {m.scheduling_off_turn_on()}
      {linked ? (
        <>
          {' '}
          <Link
            to="/app/modules"
            className="font-medium text-foreground underline underline-offset-4 max-md:py-4"
          >
            {m.scheduling_off_open_modules()}
          </Link>
        </>
      ) : null}
    </p>
  );
}
