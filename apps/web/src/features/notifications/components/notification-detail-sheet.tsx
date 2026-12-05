import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import type { NotificationInboxItem } from '../hooks/use-notification-inbox';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { resolveNotificationLinks } from '@/features/notifications/lib/notification-navigation';

export interface NotificationDetailSheetProps {
  notification?: NotificationInboxItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The one way out of the sheet to the notification's destination. */
  onOpenContext: () => void;
}

export function NotificationDetailSheet({
  notification,
  open,
  onOpenChange,
  onOpenContext,
}: NotificationDetailSheetProps) {
  // Lines that open a place of their own show as links, not as text.
  const links = notification
    ? resolveNotificationLinks(notification.source)
    : [];
  const labels = new Set(links.map(({ label }) => label));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {notification?.title ?? m.notification_detail_fallback_title()}
          </DialogTitle>
          <DialogDescription>
            {notification?.createdAtLabel ?? ''}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <p className="whitespace-pre-line text-sm leading-6">
            {notification?.body
              .split('\n')
              .filter((line) => !labels.has(line))
              .join('\n')}
          </p>
          {links.length > 0 ? (
            <ul className="grid gap-1 text-sm leading-6">
              {links.map(({ label, target }) => (
                <li key={label}>
                  <Link
                    {...target}
                    className="inline-flex min-h-11 items-center underline"
                    onClick={() => onOpenChange(false)}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button type="button" onClick={onOpenContext}>
            {notification?.actionLabel ?? m.notification_open_context()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
