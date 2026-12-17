import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type {
  PeopleListFilters,
  PeopleListPage,
  PersonDetailRecord,
} from '../../entities/people-list-item';
import type { PeopleListAccess } from '../../permissions/core-access';

export interface ListPeopleInput {
  churchId: ChurchId;
  visibleTo: PeopleListAccess;
  filters: PeopleListFilters;
  cursor?: string;
  limit: number;
}

export interface GetPersonInput {
  churchId: ChurchId;
  visibleTo: PeopleListAccess;
  /** Whether `churchAccess` is told at all; the gatekeeper's answer. */
  tellsChurchAccess: boolean;
  memberId: string;
  callerId: UserId;
}

export interface PeopleListRepository {
  /** One member the list would show, or undefined when missing, foreign or not visible to the caller. */
  get(input: GetPersonInput): Promise<PersonDetailRecord | undefined>;
  /** The Church Members the caller may see, by name then member id. Throws PeopleMinistryNotFoundError for a Ministry filter they may not see. */
  list(input: ListPeopleInput): Promise<PeopleListPage>;
}
