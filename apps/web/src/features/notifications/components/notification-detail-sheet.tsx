import { m } from '@church/i18n/messages';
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
            {notification?.body}
          </p>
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
