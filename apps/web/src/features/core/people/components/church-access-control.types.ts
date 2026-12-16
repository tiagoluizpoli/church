import type {
  GetPerson200,
  GetPerson200ChurchAccess,
} from '@/infrastructure/api/churchAPI.schemas';

export interface RefusalBody {
  error?: string;
}

export interface ChurchAccessControlProps {
  person: GetPerson200;
  churchAccess: GetPerson200ChurchAccess;
}
