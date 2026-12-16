import type { GetPerson200 } from '@/infrastructure/api/churchAPI.schemas';

export interface MemberDetailProps {
  person: GetPerson200;
}

export interface MemberDetailPageProps {
  memberId: string;
}
