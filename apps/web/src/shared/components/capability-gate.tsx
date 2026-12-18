import { m } from '@church/i18n/messages';
import type { HeldAnywhere } from '@lunalabs/permissions';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import type { CallerAccess } from '@/shared/hooks/caller-access.types';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

interface CapabilityGateProps {
  /** Asks the rules about the page: held anywhere, or for the Church itself. */
  allow: (access: CallerAccess) => HeldAnywhere | boolean;
  refusal: 'no-access' | 'not-serving';
  children?: ReactNode;
}

/**
 * UX gate only: server authorization stays the authority (ADR-0009). Fails
 * closed — the refusal shows once capabilities are known, never while they load.
 */
export function CapabilityGate({
  allow,
  refusal,
  children,
}: CapabilityGateProps) {
  const capabilities = useCallerCapabilities();

  if (capabilities.isResolving) {
    return (
      <Pending className="space-y-3" label={m.shell_route_loading()}>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-72" />
      </Pending>
    );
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
    return (
      <p className="text-muted-foreground" role="status">
        {refusal === 'no-access' ? m.shell_no_access() : m.shell_not_serving()}
      </p>
    );
  }

  return children;
}
