import type { ListPublicChurchEvents200ItemsItemBlocksItem as PublicBlock } from '@/infrastructure/api/churchAPI.schemas';

export interface PublicEventsSectionProps {
  slug: string;
}

export interface BlockRowProps {
  block: PublicBlock;
  timeZone: string;
}

export interface BlockTimeProps {
  start: string;
  movePath: PublicBlock['movePath'];
  timeZone: string;
  cancelled: boolean;
}
