import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { UserId } from '../../branded-ids/user-id';
import type {
  MinistryCandidate,
  MinistryCandidatesPage,
  MinistryMembersFilters,
  MinistryMembersPage,
  MinistrySummaryCounts,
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

export interface ListMinistryCandidatesInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  /** Marks the caller's own row. */
  callerId: UserId;
  /** Trimmed case-insensitive literal substring of name or email. */
  search?: string;
  cursor?: string;
  limit: number;
}

/** A candidate as stored: the manager turns the last two into `photoUrl`. */
export interface StoredMinistryCandidate
  extends Omit<MinistryCandidate, 'photoUrl'> {
  userId: UserId;
  photoKey: string | null;
}

export interface StoredMinistryCandidatesPage
  extends Omit<MinistryCandidatesPage, 'items'> {
  items: StoredMinistryCandidate[];
}

export interface SummarizeMinistryInput {
  churchId: ChurchId;
  ministryId: MinistryId;
}

export interface MinistryMembersRepository {
  /** The workspace header counts; undefined for a missing, archived or foreign Ministry. */
  summarize(
    input: SummarizeMinistryInput,
  ): Promise<MinistrySummaryCounts | undefined>;
  /**
   * Church Members with no active Ministry Membership in a live Ministry of
   * the Church, ordered by name then member id; undefined for a missing,
   * archived or foreign Ministry.
   */
  listCandidates(
    input: ListMinistryCandidatesInput,
  ): Promise<StoredMinistryCandidatesPage | undefined>;
  /** Active members of a live Ministry of the Church ordered by name then member id; undefined for a missing, archived or foreign Ministry. */
  list(
    input: ListMinistryMembersInput,
  ): Promise<MinistryMembersPage | undefined>;
}
