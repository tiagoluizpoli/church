import './kind-chip.css';
import {
  ArrowLeftRight,
  Bell,
  CalendarCheck2,
  CalendarClock,
  CalendarX2,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  ChipLook,
  KindChipProps,
  NotificationCategory,
} from '@/shared/components/kind-chip.types';

const LOOK: Record<NotificationCategory, ChipLook> = {
  schedules: { Icon: CalendarCheck2, tone: 'agenda' },
  availability: { Icon: CalendarClock, tone: 'answer' },
  swaps: { Icon: ArrowLeftRight, tone: 'time' },
  ministries: { Icon: Users, tone: 'serve' },
  events: { Icon: CalendarX2, tone: 'notice' },
};
const UNKNOWN: ChipLook = { Icon: Bell, tone: 'notice' };

/** A Notification category's coloured chip, the same on every screen. */
export function KindChip({ category, icon, unread, className }: KindChipProps) {
  const look = (category && LOOK[category]) || UNKNOWN;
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
