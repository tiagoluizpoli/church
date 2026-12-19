import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import type { ModuleOffScreenProps } from './module-off-screen.types';
import { buttonVariants } from '@/components/ui/button';
import { FallbackPanel } from '@/shared/components/full-screen-fallback';
import { ModuleTurnOnHint } from '@/shared/components/module-turn-on-hint';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import type { SwitchableModule } from '@/shared/utils/module-state.types';

const OFF_TITLE: Record<SwitchableModule, () => string> = {
  scheduling: () => m.scheduling_off_title(),
};

const RECHECK_INTERVAL_MS = 120_000;

/** Returning to the tab and reconnecting already read the access again (React Query's defaults). */
export function ModuleOffScreen({
  module,
  placement = 'page',
}: ModuleOffScreenProps) {
  useCallerCapabilities({
    onlyWatches: true,
    refetchInterval: RECHECK_INTERVAL_MS,
  });
  return (
    <FallbackPanel
      title={OFF_TITLE[module]()}
      headingLevel={placement === 'section' ? 2 : 1}
    >
      <ModuleTurnOnHint />
      <Link to="/app" className={buttonVariants({ className: 'min-h-11' })}>
        {m.shell_error_go_home()}
      </Link>
    </FallbackPanel>
  );
}
