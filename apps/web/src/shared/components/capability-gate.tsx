import { m } from '@church/i18n/messages';
import type { HeldAnywhere } from '@lunalabs/permissions';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { FallbackPanel } from '@/shared/components/full-screen-fallback';
import { ModuleOffScreen } from '@/shared/components/module-off-screen';
import type { CallerAccess } from '@/shared/hooks/caller-access.types';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { isModuleOff } from '@/shared/utils/module-state';
import type { SwitchableModule } from '@/shared/utils/module-state.types';

interface CapabilityGateProps {
  /** The Module the page belongs to: while it is off, the off screen shows whatever the caller holds. */
  module?: SwitchableModule;
  /** Asks the rules about the page: held anywhere, or for the Church itself. */
  allow: (access: CallerAccess) => HeldAnywhere | boolean;
  refusal: 'no-access' | 'not-serving';
  children?: ReactNode;
}

/** A page waiting to know what the caller may open. */
export function AccessPending() {
  return (
    <Pending className="space-y-3" label={m.shell_route_loading()}>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-72" />
    </Pending>
  );
}

/**
 * UX gate only: server authorization stays the authority (ADR-0009). Fails
 * closed — the refusal shows once capabilities are known, never while they load.
 */
export function CapabilityGate({
  module,
  allow,
  refusal,
  children,
}: CapabilityGateProps) {
  const capabilities = useCallerCapabilities();

  if (capabilities.isResolving) {
    return <AccessPending />;
  }

  if (module && isModuleOff({ module, modulesOn: capabilities.modulesOn })) {
    return <ModuleOffScreen module={module} />;
  }

  // A failed read is not a refusal: say so and offer to try again.
  if (capabilities.isError) {
    return (
      <div className="flex flex-wrap items-center gap-3" role="alert">
        <p className="text-muted-foreground">{m.shell_capabilities_error()}</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={capabilities.retry}
        >
          {m.common_retry()}
        </Button>
      </div>
    );
  }

  if (!allow(capabilities.access)) {
    if (refusal === 'no-access') {
      return (
        <FallbackPanel
          title={m.shell_no_access_title()}
          description={m.shell_no_access()}
        >
          <Link to="/app" className={buttonVariants({ className: 'min-h-11' })}>
            {m.shell_error_go_home()}
          </Link>
        </FallbackPanel>
      );
    }
    return (
      <p className="text-muted-foreground" role="status">
        {m.shell_not_serving()}
      </p>
    );
  }

  return children;
}
