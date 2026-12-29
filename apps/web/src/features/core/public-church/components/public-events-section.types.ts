import type { CalendarDay } from '@lunalabs/time';
import type { ListPublicChurchEvents200ItemsItemBlocksItem as PublicBlock } from '@/infrastructure/api/churchAPI.schemas';

export interface PublicEventsSectionProps {
  slug: string;
}

export interface BlockRowProps {
  block: PublicBlock;
  eventDay: CalendarDay;
  timeZone: string;
}

export interface BlockTimeProps {
  start: string;
  movePath: PublicBlock['movePath'];
  eventDay: CalendarDay;
  timeZone: string;
  cancelled: boolean;
}
