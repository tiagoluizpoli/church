import type { AppConfig } from '@church/app-config';
import type { MemberCountRepository } from '@/modules/billing/domain/contracts/infrastructure/member-count.repository';

export interface CountMembersJobDependencies {
  memberCountRepository: MemberCountRepository;
  policy: Pick<AppConfig['billing'], 'memberCountIntervalMs'>;
}
