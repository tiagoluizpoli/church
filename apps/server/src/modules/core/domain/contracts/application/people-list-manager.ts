import type { AppConfig } from '@church/app-config';
import type { AuthorityActor } from '../../authority/types';
import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { UserId } from '../../branded-ids/user-id';
import type {
  PeopleListFilters,
  PeopleListPage,
  PersonChurchAccess,
  PersonChurchAccessRecord,
  PersonDetailView,
} from '../../entities/people-list-item';
import type { PeopleListAccess } from '../../permissions/core-access';
import type { IAuthorityManager } from './authority-manager';
import type { IOwnershipTransferManager } from './ownership-transfer-manager';
import type { PeopleListRepository } from '@/modules/core/domain/contracts/infrastructure/people-list.repository';

export interface ListPeopleRequest {
  churchId: ChurchId;
  visibleTo: PeopleListAccess;
  filters: PeopleListFilters;
  cursor?: string;
  limit?: number;
}

export interface GetPersonRequest {
  churchId: ChurchId;
  visibleTo: PeopleListAccess;
  memberId: string;
  callerId: UserId;
  /** The caller as this request already read it; reused for the hints instead of a fresh read. */
  callerActor?: AuthorityActor;
}

/** Church access without the Ownership Transfer, which is read only for who is told of it. */
export type ChurchAccessHints = Omit<PersonChurchAccess, 'ownershipTransfer'>;

export interface ChurchAccessForInput {
  churchId: ChurchId;
  visibleTo: PeopleListAccess;
  stored: PersonChurchAccessRecord;
}

/** One Access Role asked about, given to or taken from this person. */
export interface RoleHintInput {
  churchId: ChurchId;
  visibleTo: PeopleListAccess;
  permission: 'core:access-roles.change' | 'core:own-access-roles.change';
  role: string;
  /** Left out for a Church-wide role. */
  ministryId?: MinistryId | null;
  isSelf: boolean;
}

export interface IPeopleListManager {
  get(input: GetPersonRequest): Promise<PersonDetailView | undefined>;
  list(input: ListPeopleRequest): Promise<PeopleListPage>;
}

export interface DbPeopleListManagerDependencies {
  peopleListRepository: PeopleListRepository;
  authorityManager: IAuthorityManager;
  ownershipTransferManager: IOwnershipTransferManager;
  config: Pick<AppConfig, 'people'>;
  /** The Church-wide Access Roles `grantAccessRole` gives, each Module's own. */
  grantableRoles: readonly string[];
}
