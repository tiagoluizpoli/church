import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { RoleId } from '../../branded-ids/role-id';
import type { UserId } from '../../branded-ids/user-id';
import type { VolunteerId } from '../../branded-ids/volunteer-id';
import type { MinistryAccessLevel } from '../../entities/ministry-membership';
import type { Volunteer, VolunteerStatus } from '../../entities/volunteer';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface VolunteerLeadership {
  ministryId: MinistryId;
  ministryName: string;
}

/**
 * A volunteer's membership within a single ministry.
 *
 * A member may be qualified for several roles. `ministryAccessLevel` is
 * ministry-wide.
 */
export interface MinistryMembership {
  volunteerId: VolunteerId;
  /** Roles this member is qualified to fill, including global roles. */
  qualifiedRoleIds: string[];
  ministryAccessLevel: MinistryAccessLevel;
}

export interface VolunteerRepository {
  getById(input: GetVolunteerByIdInput): Promise<Volunteer>;

  findByUserId(input: FindVolunteerByUserIdInput): Promise<Volunteer | null>;

  hasMembershipInMinistry(
    input: HasMembershipInMinistryInput,
  ): Promise<boolean>;

  hasRoleQualification(input: HasRoleQualificationInput): Promise<boolean>;

  listQualifiedForRole(
    input: ListQualifiedVolunteersForRoleInput,
  ): Promise<Volunteer[]>;
  /** `listQualifiedForRole` for several Roles in one read, keyed by Role id; every Role has an entry. */
  listQualifiedForRoles(
    input: ListQualifiedVolunteersForRolesInput,
  ): Promise<Map<string, Volunteer[]>>;

  updateStatus(input: UpdateVolunteerStatusInput): Promise<void>;

  /** Find a volunteer by their auth userId without knowing the churchId. */
  findByUserIdGlobally(
    input: FindVolunteerByUserIdGloballyInput,
  ): Promise<Volunteer | null>;

  /** Check if a volunteer holds a leadership role in the given ministry. */
  hasLeadershipInMinistry(
    input: HasLeadershipInMinistryInput,
  ): Promise<boolean>;

  /** List every ministry in which the volunteer is a leader. */
  listLedMinistries(
    input: ListLedMinistriesInput,
  ): Promise<VolunteerLeadership[]>;

  /** Bulk-fetch volunteers by a list of ids (all within the same church). */
  /** By name as people read it, then id. */
  listByIds(input: ListVolunteersByIdsInput): Promise<Volunteer[]>;

  /**
   * List all ministry IDs where the volunteer is an active member: archived ones
   * first, then by name as people read it, then id.
   */
  listMemberMinistryIds(
    input: ListMemberMinistryIdsInput,
  ): Promise<MinistryId[]>;

  /**
   * List active memberships (qualified roles, ministry access level) for
   * a ministry, by name in character-code order, then Volunteer id. Used for
   * candidate eligibility in the builder.
   */
  listMinistryMemberships(
    input: ListMinistryMembershipsInput,
  ): Promise<MinistryMembership[]>;

  /** User ids of the Ministry's active leaders, in this Church only. */
  listActiveLeaderUserIds(
    input: ListActiveLeaderUserIdsInput,
  ): Promise<UserId[]>;

  /**
   * Every active leadership of an active Ministry in this Church, by current
   * (not retired) profile: one row per User and Ministry.
   */
  listActiveMinistryLeaderships(
    input: ListActiveMinistryLeadershipsInput,
  ): Promise<ActiveMinistryLeadership[]>;
}

export interface ListActiveMinistryLeadershipsInput {
  churchId: ChurchId;
  tx?: TransactionContext;
}

export interface ActiveMinistryLeadership {
  userId: UserId;
  ministryId: MinistryId;
}

export interface ListActiveLeaderUserIdsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  tx?: TransactionContext;
}

export interface GetVolunteerByIdInput {
  churchId: ChurchId;
  id: VolunteerId;
  tx?: TransactionContext;
}

export interface FindVolunteerByUserIdInput {
  churchId: ChurchId;
  userId: UserId;
  tx?: TransactionContext;
}

export interface HasMembershipInMinistryInput {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  ministryId: MinistryId;
  tx?: TransactionContext;
}

export interface HasRoleQualificationInput {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  ministryId: MinistryId;
  roleId: RoleId;
  tx?: TransactionContext;
}

export interface ListQualifiedVolunteersForRoleInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  roleId: RoleId;
  tx?: TransactionContext;
}

export interface ListQualifiedVolunteersForRolesInput
  extends Omit<ListQualifiedVolunteersForRoleInput, 'roleId'> {
  roleIds: RoleId[];
}

export interface UpdateVolunteerStatusInput {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  status: VolunteerStatus;
  tx?: TransactionContext;
}

export interface FindVolunteerByUserIdGloballyInput {
  userId: UserId;
  tx?: TransactionContext;
}

export interface HasLeadershipInMinistryInput {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  ministryId: MinistryId;
  tx?: TransactionContext;
}

export interface ListLedMinistriesInput {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  tx?: TransactionContext;
}

export interface ListVolunteersByIdsInput {
  churchId: ChurchId;
  ids: VolunteerId[];
  tx?: TransactionContext;
}

export interface ListMemberMinistryIdsInput {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  tx?: TransactionContext;
}

export interface ListMinistryMembershipsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  tx?: TransactionContext;
}
