import { member } from '@church/db';
import { count, eq } from 'drizzle-orm';
import type {
  CountMembersInput,
  MemberCountRepository,
} from '../../domain/contracts/infrastructure/member-count.repository';
import type { DrizzleMemberCountRepositoryInput } from './drizzle-member-count.repository.types';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** shortcut: a live count until the count job (#1763) keeps the month's highest. */
export class DrizzleMemberCountRepository implements MemberCountRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleMemberCountRepositoryInput) {
    this.db = db;
  }

  async countLive({ churchId, tx }: CountMembersInput): Promise<number> {
    // list-order: an aggregate
    const [row] = await getClient({ db: this.db, tx })
      .select({ value: count() })
      .from(member)
      .where(eq(member.organizationId, churchId));
    return row?.value ?? 0;
  }
}
