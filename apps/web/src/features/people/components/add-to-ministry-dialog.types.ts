import type { GetPerson200AddableMinistriesItem } from '@/infrastructure/api/churchAPI.schemas';

export interface AddToMinistryDialogProps {
  memberId: string;
  personName: string;
  /** The server's addable list, already ordered. */
  ministries: GetPerson200AddableMinistriesItem[];
}
