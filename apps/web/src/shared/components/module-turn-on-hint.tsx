import { m } from '@church/i18n/messages';

/** The one place that says how a Module that is off gets turned on. */
export function ModuleTurnOnHint() {
  return (
    <p className="text-balance text-muted-foreground">
      {m.scheduling_off_ask_admin()}
    </p>
  );
}
