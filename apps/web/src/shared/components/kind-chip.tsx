import { Bell } from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  ChipLook,
  KindChipProps,
} from '@/shared/components/kind-chip.types';
import { useNotificationCatalog } from '@/shared/components/notification-catalog';
import { ToneChip } from '@/shared/components/tone-chip';

const UNKNOWN: ChipLook = { Icon: Bell, tone: 'notice' };

/** A Notification category's coloured chip, the same on every screen. */
export function KindChip({ category, icon, unread, className }: KindChipProps) {
  const { categories } = useNotificationCatalog();
  const look = (category && categories[category]) || UNKNOWN;
  return (
    <ToneChip
      icon={icon ?? look.Icon}
      tone={look.tone}
      className={cn('relative', className)}
    >
      {unread ? (
        <span className="absolute -top-1 -right-1 size-3 rounded-full bg-primary ring-2 ring-card" />
      ) : null}
    </ToneChip>
  );
}
