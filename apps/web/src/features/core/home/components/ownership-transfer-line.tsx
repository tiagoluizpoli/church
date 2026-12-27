import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Hourglass } from 'lucide-react';
import type { HomeSectionProps } from '@/shared/components/home-section-props.types';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { ownOwnershipTransferQueryKey } from '@/shared/people/people-query-keys';
import { formatInstantOf } from '@/shared/utils/church-time';
import { peopleApi } from '@/utils/api-instances';

/**
 * The waiting Ownership Transfer, for the Owner who can stop it and the person who receives it. The
 * server decides who those are; everybody else gets nothing, and a failed read says nothing either:
 * the notification still tells both.
 */
export function OwnershipTransferLine({ churchId, userId }: HomeSectionProps) {
  const { access, memberId } = useCallerCapabilities({ onlyWatches: true });
  const { churchTimezone: timeZone } = useTimezone();
  const { data } = useQuery({
    queryKey: ownOwnershipTransferQueryKey({ churchId, userId }),
    queryFn: () => peopleApi.getOwnOwnershipTransfer(),
    meta: { showsOwnError: true },
  });
  const transfer = data?.pending;
  if (!transfer) return null;
  const { receiver, effectiveAt, canCancel } = transfer;
  const when = formatInstantOf({ value: effectiveAt, timeZone });
  // A receiver who can't open People has no page of their own to see it on.
  const canOpen = access.heldAnywhere({ permission: 'core:people.view' });
  return (
    <div className="surface-subtle workspace-panel flex flex-wrap items-center justify-between gap-x-3">
      <div className="flex min-h-11 min-w-0 items-center gap-2 text-sm">
        <Hourglass
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground"
        />
        <p className="min-w-0">
          <span className="font-medium">
            {canCancel
              ? m.person_transfer_pending({ name: receiver.name, when })
              : m.person_transfer_pending_self({ when })}
          </span>{' '}
          <span className="text-muted-foreground">
            {m.person_transfer_pending_until()}
          </span>
        </p>
      </div>
      {canOpen && memberId ? (
        <Link
          to="/app/people/$memberId/access"
          params={{ memberId }}
          className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
        >
          {m.person_transfer_open_pending()}
        </Link>
      ) : null}
    </div>
  );
}
