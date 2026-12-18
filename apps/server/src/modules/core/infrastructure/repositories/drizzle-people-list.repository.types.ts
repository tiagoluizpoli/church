import type { ChurchId } from '../../domain/branded-ids/church-id';
import type { PeopleListFilters } from '../../domain/entities/people-list-item';
import type { PeopleListAccess } from '../../domain/permissions/core-access';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzlePeopleListRepositoryInput {
  db: AnyDrizzleDb;
}

export interface ActiveMembershipInput {
  churchId: string;
}

export interface VisibleScopeInput {
  churchId: ChurchId;
  visibleTo: PeopleListAccess;
}

export interface VisibleMembershipInput extends VisibleScopeInput {
  /** Narrows to one visible Ministry and/or Ministry Access Level on the same membership. */
  ministryId?: string;
  level?: 'leader' | 'volunteer';
}

export interface MemberFilterInput extends VisibleScopeInput {
  filters: PeopleListFilters;
}

export interface MinistriesOfInput extends VisibleScopeInput {
  userIds: string[];
}

export interface RowHoldsInput {
  churchId: ChurchId;
  /** A Church-wide Access Role. */
  role: string;
}
