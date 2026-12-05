import type { ChurchId, MinistryId, UserId } from '../../branded-ids';
import type {
  MinistryMembersFilters,
  MinistryMembersPage,
} from '../../entities/ministry-member';

export interface ListMinistryMembersInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  /** Marks the caller's own row. */
  callerId: UserId;
  filters: MinistryMembersFilters;
  cursor?: string;
  limit: number;
}

export interface MinistryMembersRepository {
  /** Active members of a live Ministry of the Church ordered by name then member id; undefined for a missing, archived or foreign Ministry. */
  list(
    input: ListMinistryMembersInput,
  ): Promise<MinistryMembersPage | undefined>;
}
