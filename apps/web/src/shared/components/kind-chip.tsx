import './kind-chip.css';
import { Bell } from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  ChipLook,
  KindChipProps,
} from '@/shared/components/kind-chip.types';
import { useNotificationCatalog } from '@/shared/components/notification-catalog';

const UNKNOWN: ChipLook = { Icon: Bell, tone: 'notice' };

/** A Notification category's coloured chip, the same on every screen. */
export function KindChip({ category, icon, unread, className }: KindChipProps) {
  const { categories } = useNotificationCatalog();
  const look = (category && categories[category]) || UNKNOWN;
  const Icon = icon ?? look.Icon;
  return (
    <span
      aria-hidden
      className={cn('dash-chip relative shrink-0', className)}
      data-tone={look.tone}
    >
      <Icon className="size-[55%]" />
      {unread ? (
        <span className="absolute -top-1 -right-1 size-3 rounded-full bg-primary ring-2 ring-card" />
      ) : null}
    </span>
  );
}
