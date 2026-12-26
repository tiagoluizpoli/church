import type { AppConfig } from '@church/app-config';
import type { ObjectStorage } from '@lunalabs/file-storage';
import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { UserId } from '../../branded-ids/user-id';
import type {
  MinistryCandidatesPage,
  MinistryMembersFilters,
  MinistryMembersPage,
  MinistrySummaryCounts,
} from '../../entities/ministry-member';
import type { MinistryMembersRepository } from '@/modules/core/domain/contracts/infrastructure/ministry-members.repository';

export interface ListMinistryMembersRequest {
  churchId: ChurchId;
  /** A Ministry the controller already authorized the caller to manage. */
  ministryId: MinistryId;
  callerId: UserId;
  filters: MinistryMembersFilters;
  cursor?: string;
  limit?: number;
}

export interface ListMinistryCandidatesRequest {
  churchId: ChurchId;
  /** A Ministry the controller already authorized the caller to manage. */
  ministryId: MinistryId;
  callerId: UserId;
  search?: string;
  cursor?: string;
  limit?: number;
}

export interface SummarizeMinistryRequest {
  churchId: ChurchId;
  /** A Ministry the controller already authorized the caller to manage. */
  ministryId: MinistryId;
}

export interface IMinistryMembersListManager {
  /** The workspace header counts; undefined for a missing, archived or foreign Ministry. */
  summarize(
    input: SummarizeMinistryRequest,
  ): Promise<MinistrySummaryCounts | undefined>;
  /** Who could be added to the Ministry; undefined for a missing, archived or foreign Ministry. */
  listCandidates(
    input: ListMinistryCandidatesRequest,
  ): Promise<MinistryCandidatesPage | undefined>;
  /** Undefined for a missing, archived or foreign Ministry. */
  list(
    input: ListMinistryMembersRequest,
  ): Promise<MinistryMembersPage | undefined>;
}

export interface DbMinistryMembersListManagerDependencies {
  ministryMembersRepository: MinistryMembersRepository;
  objectStorage: Pick<ObjectStorage, 'publicUrl'>;
  config: Pick<AppConfig, 'people'>;
}
