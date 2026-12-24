import { church, churchModule, member, user } from '@church/db';
import { and, asc, eq, exists, gt, inArray, sql } from 'drizzle-orm';
import type {
  AnnouncedChurch,
  BillingAudienceRepository,
  IsBillingContactEmailInput,
  ListBillingContactsInput,
  ListChurchesInput,
} from '../../domain/contracts/infrastructure/billing-audience.repository';
import {
  courtesyPeriodsColumn,
  courtesyPeriodsFrom,
} from './courtesy-periods.sql';
import type {
  DrizzleBillingAudienceRepositoryInput,
  ListHoldersInput,
} from './drizzle-billing-audience.repository.types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { holdsChurchRole } from '@/modules/core/infrastructure/repositories/access-conditions';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** The Owner holds bills by derivation and Finance by its grant. */
const BILLING_CONTACT_ROLES = ['owner', 'finance'];

export class DrizzleBillingAudienceRepository
  implements BillingAudienceRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleBillingAudienceRepositoryInput) {
    this.db = db;
  }

  listBillingContacts({
    churchId,
    tx,
  }: ListBillingContactsInput): Promise<UserId[]> {
    return this.listHolders({ churchId, tx, roles: BILLING_CONTACT_ROLES });
  }

  listOwners({ churchId, tx }: ListBillingContactsInput): Promise<UserId[]> {
    return this.listHolders({ churchId, tx, roles: ['owner'] });
  }

  async isBillingContactEmail({
    churchId,
    email,
    tx,
  }: IsBillingContactEmailInput): Promise<boolean> {
    // list-order: an existence test, whose one row is never ordered
    const [row] = await getClient({ db: this.db, tx })
      .select({ one: sql`1` })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(
        and(
          eq(member.organizationId, churchId),
          sql`lower(${user.email}) = lower(${email})`,
          holdsChurchRole({
            userId: member.userId,
            churchId,
            roles: BILLING_CONTACT_ROLES,
          }),
        ),
      )
      .limit(1);
    return row !== undefined;
  }

  async listChurches({
    modules,
    limit,
    after,
    tx,
  }: ListChurchesInput): Promise<AnnouncedChurch[]> {
    const client = getClient({ db: this.db, tx });
    const isOn = modules
      ? // list-order: an EXISTS test, whose rows are never read.
        client
          .select({ one: sql`1` })
          .from(churchModule)
          .where(
            and(
              eq(churchModule.churchId, church.id),
              inArray(churchModule.module, [...modules]),
              eq(churchModule.isOn, true),
            ),
          )
      : undefined;
    const query = client
      .select({
        id: church.id,
        timeZone: church.timezone,
        periods: courtesyPeriodsColumn(church.id),
      })
      .from(church)
      .where(
        and(
          isOn ? exists(isOn) : undefined,
          after ? gt(church.id, after) : undefined,
        ),
      )
      .orderBy(asc(church.id));
    const rows = await (limit === undefined ? query : query.limit(limit));
    return rows.map(({ id, timeZone, periods }) => ({
      churchId: ChurchId.from(id),
      timeZone,
      courtesyPeriods: courtesyPeriodsFrom(periods),
    }));
  }

  private async listHolders({
    churchId,
    tx,
    roles,
  }: ListHoldersInput): Promise<UserId[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({ userId: member.userId })
      .from(member)
      .where(
        and(
          eq(member.organizationId, churchId),
          holdsChurchRole({
            userId: member.userId,
            churchId,
            roles,
          }),
        ),
      )
      .orderBy(asc(member.userId), asc(member.id));
    return rows.map(({ userId }) => UserId.from(userId));
  }
}
