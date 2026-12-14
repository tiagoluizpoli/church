import type {
  LoadedWithQueuedIdentityInput,
  QueuedIdentity,
  WithQueuedIdentityInput,
} from '../domain/contracts/application/core-notification-kinds';
import type { LoadedKindFacts } from '../domain/contracts/application/notification-kind-registry';

/** Facts read at delivery plus the identity frozen at queue time, never the Church's current one. */
export function withQueuedIdentity<TResolved, TData extends QueuedIdentity>({
  resolved,
  data,
}: WithQueuedIdentityInput<TResolved, TData>): LoadedKindFacts<
  TResolved & QueuedIdentity
> {
  const { churchLogoUrl, churchAccent } = data;
  return {
    status: 'loaded',
    facts: { ...resolved, churchLogoUrl, churchAccent },
  };
}

/** As `withQueuedIdentity`, or `gone` when the change's subject no longer exists. */
export function loadedWithQueuedIdentity<
  TResolved,
  TData extends QueuedIdentity,
>({
  resolved,
  data,
}: LoadedWithQueuedIdentityInput<TResolved, TData>): LoadedKindFacts<
  TResolved & QueuedIdentity
> {
  return resolved === null
    ? { status: 'gone' }
    : withQueuedIdentity({ resolved, data });
}
