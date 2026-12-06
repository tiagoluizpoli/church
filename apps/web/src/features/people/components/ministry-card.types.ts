import type { GetPerson200MinistriesItem } from '@/infrastructure/api/churchAPI.schemas';

export interface MinistryCardProps {
  card: GetPerson200MinistriesItem;
  memberId: string;
  personName: string;
  isSelf: boolean;
}

/** The Ministry Membership actions a card or a row offers. */
export type MinistryCardAction = 'roles' | 'level' | 'remove';
