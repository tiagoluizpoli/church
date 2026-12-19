import type { SQLWrapper } from 'drizzle-orm';
import type { ChurchId } from '../../domain/branded-ids/church-id';
import type { UserId } from '../../domain/branded-ids/user-id';
import type { VolunteerId } from '../../domain/branded-ids/volunteer-id';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface ModulesOnInput {
  /** One Church, or the outer query's column that names it. */
  churchId: ChurchId | SQLWrapper;
}

export interface ChurchScopedLookupInput {
  db: AnyDrizzleDb;
  churchId: ChurchId;
  userId: UserId;
}

export interface ResolveMembershipFactsInput {
  db: AnyDrizzleDb;
  churchId: ChurchId;
  userId: UserId;
  volunteerId: VolunteerId;
}

export interface MembershipRoleRow {
  membershipId: string;
  roleId: string;
}

export interface DrizzleAuthorityActorResolverInput {
  db: AnyDrizzleDb;
}
