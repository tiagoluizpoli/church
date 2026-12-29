import { church, churchAddress, member, organization } from '@church/db';
import { nowAsDate } from '@lunalabs/time';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { ChurchId } from '../../domain/branded-ids/church-id';
import type {
  ChurchMembershipComparison,
  ChurchMembershipRepository,
  ChurchMembershipSummary,
  ListChurchMembershipsByUserIdInput,
  TouchChurchMembershipOpenedInput,
} from '../../domain/contracts/infrastructure/church-membership.repository';
import {
  isChurchAdmin,
  isChurchOwner,
} from '../repositories/access-conditions';
import { getClient } from '../repositories/helpers';
import type { DrizzleChurchMembershipRepositoryInput } from './drizzle-church-membership-repository.types';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** The User's own Church Membership row: are they an admin of that Church? */
const ownAdminAccess = isChurchAdmin({
  userId: member.userId,
  churchId: member.organizationId,
});

/** The same row: are they its Owner? */
const ownOwnership = isChurchOwner({
  userId: member.userId,
  churchId: member.organizationId,
});

/**
 * Reads Better Auth's `member` table directly — the same source
 * `DrizzleAuthorityActorResolver.findChurchMembership` uses for one Church,
 * this lists every Church the User belongs to, for the auto-select and
 * selection-required branches of Active Church resolution.
 */
export class DrizzleChurchMembershipRepository
  implements ChurchMembershipRepository
{
  constructor({ db }: DrizzleChurchMembershipRepositoryInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  async listByUserId(
    input: ListChurchMembershipsByUserIdInput,
  ): Promise<ChurchMembershipSummary[]> {
    const rows = await getClient({ db: this.db, tx: input.tx })
      .select({
        organizationId: member.organizationId,
        isAdmin: ownAdminAccess,
      })
      .from(member)
      .where(eq(member.userId, input.userId))
      // No caller shows an order (they count the rows): natural key, then id.
      .orderBy(asc(member.organizationId), asc(member.id));

    return rows.map((row) => ({
      churchId: row.organizationId as ChurchId,
      accessLevel: row.isAdmin ? 'admin' : 'member',
    }));
  }

  async listComparisonsByUserId(
    input: ListChurchMembershipsByUserIdInput,
  ): Promise<ChurchMembershipComparison[]> {
    const rows = await getClient({ db: this.db, tx: input.tx })
      .select({
        organizationId: member.organizationId,
        isAdmin: ownAdminAccess,
        isOwner: ownOwnership,
        lastOpenedAt: member.lastOpenedAt,
        churchName: organization.name,
        timezone: church.timezone,
        logoKey: church.logoKey,
        accentColor: church.accentColor,
        mainBairro: churchAddress.bairro,
        mainCity: churchAddress.city,
        mainUf: churchAddress.uf,
      })
      .from(member)
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .innerJoin(church, eq(church.id, member.organizationId))
      .leftJoin(
        churchAddress,
        and(
          eq(churchAddress.churchId, member.organizationId),
          eq(churchAddress.isMain, true),
        ),
      )
      .where(eq(member.userId, input.userId))
      .orderBy(
        asc(sql`lower(${organization.name})`),
        asc(member.organizationId),
        asc(member.id),
      );

    return rows.map((row) => ({
      churchId: row.organizationId as ChurchId,
      accessLevel: row.isAdmin ? 'admin' : 'member',
      isOwner: row.isOwner,
      churchName: row.churchName,
      timezone: row.timezone,
      logoKey: row.logoKey,
      accentColor: row.accentColor,
      lastOpenedAt: row.lastOpenedAt,
      mainAddress:
        row.mainBairro === null || row.mainCity === null || row.mainUf === null
          ? null
          : { bairro: row.mainBairro, city: row.mainCity, uf: row.mainUf },
    }));
  }

  async touchOpened(input: TouchChurchMembershipOpenedInput): Promise<void> {
    await getClient({ db: this.db, tx: input.tx })
      .update(member)
      .set({ lastOpenedAt: nowAsDate() })
      .where(
        and(
          eq(member.organizationId, input.churchId),
          eq(member.userId, input.userId),
        ),
      );
  }
}
