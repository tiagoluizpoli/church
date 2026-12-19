import { member, ministry } from '@church/db';
import { and, asc, eq, exists, inArray, sql } from 'drizzle-orm';
import type { ChurchId } from '../../domain/branded-ids/church-id';
import type {
  ListSchedulingScopesInput,
  SchedulingScope,
  SchedulingScopeRepository,
} from '../../domain/contracts/infrastructure/scheduling-scope.repository';
import {
  isChurchAdmin,
  leadsMinistry,
} from '../repositories/access-conditions';
import { modulesOnIn } from './drizzle-authority-actor-resolver';
import type { DrizzleSchedulingScopeResolverInput } from './drizzle-scheduling-scope-resolver.types';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/**
 * Resolves a User's scheduling scope across Churches: where they are an admin,
 * and where they lead any Ministry.
 */
export class DrizzleSchedulingScopeResolver
  implements SchedulingScopeRepository
{
  constructor({ db }: DrizzleSchedulingScopeResolverInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  async listSchedulingScopes(
    input: ListSchedulingScopesInput,
  ): Promise<SchedulingScope[]> {
    const { userId, churchIds } = input;
    const person = {
      userId: member.userId,
      churchId: member.organizationId,
    };
    const ledMinistries = this.db
      .select({ one: sql`1` })
      .from(ministry)
      .where(
        and(
          eq(ministry.churchId, member.organizationId),
          leadsMinistry({ ...person, ministryId: ministry.id }),
        ),
      );
    const rows = await this.db
      .select({
        churchId: member.organizationId,
        isAdmin: isChurchAdmin(person),
        leadsMinistry: exists(ledMinistries).mapWith(Boolean),
        modulesOn: modulesOnIn({ churchId: member.organizationId }),
      })
      .from(member)
      .where(
        and(
          eq(member.userId, userId),
          inArray(member.organizationId, churchIds),
        ),
      )
      .orderBy(asc(member.organizationId), asc(member.id));
    return rows.map((row) => ({
      churchId: row.churchId as ChurchId,
      churchAccessLevel: row.isAdmin ? 'admin' : 'member',
      leadsMinistry: row.leadsMinistry,
      modulesOn: row.modulesOn,
    }));
  }
}
