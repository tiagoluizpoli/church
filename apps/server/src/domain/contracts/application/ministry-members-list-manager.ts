import type { AppConfig } from '@church/app-config';
import type { ChurchId, MinistryId, UserId } from '../../branded-ids';
import type {
  MinistryMembersFilters,
  MinistryMembersPage,
} from '../../entities/ministry-member';
import type { MinistryMembersRepository } from '@/domain/contracts/infrastructure/ministry-members.repository';

export interface ListMinistryMembersRequest {
  churchId: ChurchId;
  /** A Ministry the controller already authorized the caller to manage. */
  ministryId: MinistryId;
  callerId: UserId;
  filters: MinistryMembersFilters;
  cursor?: string;
  limit?: number;
}

export interface IMinistryMembersListManager {
  /** Undefined for a missing, archived or foreign Ministry. */
  list(
    input: ListMinistryMembersRequest,
  ): Promise<MinistryMembersPage | undefined>;
}

export interface DbMinistryMembersListManagerDependencies {
  ministryMembersRepository: MinistryMembersRepository;
  config: Pick<AppConfig, 'people'>;
}
