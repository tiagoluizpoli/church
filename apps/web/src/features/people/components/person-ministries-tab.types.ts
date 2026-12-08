import type {
  GetPerson200,
  GetPerson200MinistriesItem,
} from '@/infrastructure/api/churchAPI.schemas';

/** One of the person's Ministry Memberships, with the person it belongs to. */
export interface PersonMinistryProps {
  person: GetPerson200;
  card: GetPerson200MinistriesItem;
}
