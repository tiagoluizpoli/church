import { ArrowRight } from 'lucide-react';
import type { NotificationActionTagProps } from './notification-action-tag.types';

/** The verb for a kind that needs the person: a tag inside the row's click, not a button. */
export function NotificationActionTag({ action }: NotificationActionTagProps) {
  if (!action) return null;
  return (
    <span className="radius-control inline-flex h-6 shrink-0 items-center gap-1 bg-primary/10 px-2 font-semibold text-primary text-xs">
      {action}
      <ArrowRight aria-hidden className="size-3" />
    </span>
  );
}
