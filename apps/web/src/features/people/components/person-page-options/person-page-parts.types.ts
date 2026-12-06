import type {
  GetPerson200,
  GetPerson200MinistriesItem,
} from '@/infrastructure/api/churchAPI.schemas';

export interface PersonProps {
  person: GetPerson200;
}

export interface MinistryRowProps {
  card: GetPerson200MinistriesItem;
}
