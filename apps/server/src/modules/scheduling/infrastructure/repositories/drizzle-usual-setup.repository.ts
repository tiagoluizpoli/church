import { templateTimeBlock, usuallyServes, usualSetup } from '@church/db';
import { and, asc, eq, getTableColumns } from 'drizzle-orm';
import type {
  ListUsualSetupByMinistryInput,
  ListUsualSetupsByChurchInput,
  UpsertUsualSetupBlockInput,
  UsualSetupRepository,
} from '../../domain/contracts/infrastructure/usual-setup.repository';
import type { UsualSetup } from '../../domain/entities/usual-setup';
import { mapUsualSetup } from '../mappers/usual-setup.mapper';
import type {
  DrizzleUsualSetupRepositoryInput,
  ListUsualSetupRowsInput,
} from './drizzle-usual-setup.repository.types';
import {
  getClient,
  withChurchIsolation,
} from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleUsualSetupRepository implements UsualSetupRepository {
  constructor({ db }: DrizzleUsualSetupRepositoryInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  async listByMinistry(
    input: ListUsualSetupByMinistryInput,
  ): Promise<UsualSetup[]> {
    return this.list({
      tx: input.tx,
      where: and(
        eq(usuallyServes.ministryId, input.ministryId),
        withChurchIsolation({ table: usuallyServes, churchId: input.churchId }),
      ),
    });
  }

  async listByChurch(
    input: ListUsualSetupsByChurchInput,
  ): Promise<UsualSetup[]> {
    return this.list({
      tx: input.tx,
      where: withChurchIsolation({
        table: usuallyServes,
        churchId: input.churchId,
      }),
    });
  }

  /** Core's answers, each with Scheduling's staffing where it serves. */
  private async list({
    tx,
    where,
  }: ListUsualSetupRowsInput): Promise<UsualSetup[]> {
    const db = getClient({ db: this.db, tx });
    // list-order: ends in the answer's unique key (Ministry, block); block order leads.
    const rows = await db
      .select({
        answer: getTableColumns(usuallyServes),
        staffing: getTableColumns(usualSetup),
      })
      .from(usuallyServes)
      .innerJoin(
        templateTimeBlock,
        eq(templateTimeBlock.id, usuallyServes.templateTimeBlockId),
      )
      .leftJoin(
        usualSetup,
        and(
          eq(usualSetup.ministryId, usuallyServes.ministryId),
          eq(
            usualSetup.sourceTemplateTimeBlockId,
            usuallyServes.templateTimeBlockId,
          ),
        ),
      )
      .where(where)
      .orderBy(
        asc(templateTimeBlock.templateId),
        asc(templateTimeBlock.order),
        asc(usuallyServes.ministryId),
        asc(usuallyServes.templateTimeBlockId),
      );

    return rows.map(mapUsualSetup);
  }

  async upsertBlock({
    churchId,
    ministryId,
    entry,
    tx,
  }: UpsertUsualSetupBlockInput): Promise<UsualSetup> {
    const db = getClient({ db: this.db, tx });
    const answer = {
      churchId,
      ministryId,
      templateTimeBlockId: entry.sourceTemplateTimeBlockId,
      serves: entry.serves,
    };
    const key = and(
      eq(usualSetup.ministryId, ministryId),
      eq(usualSetup.sourceTemplateTimeBlockId, entry.sourceTemplateTimeBlockId),
    );
    // A "no" holds no staffing: Core keeps the answer alone.
    if (!entry.serves) {
      await db.delete(usualSetup).where(key);
      return mapUsualSetup({ answer, staffing: null });
    }
    const values = {
      shiftSplit: entry.shiftSplit,
      headcounts: entry.headcounts.map((headcount) => ({
        shiftIndex: headcount.shiftIndex,
        sectorId: headcount.sectorId as string,
        roleId: headcount.roleId as string,
        peopleNeeded: headcount.peopleNeeded,
      })),
    };
    // One statement on the Ministry/block key, so a concurrent save of
    // another block never reads or rewrites this one.
    const [row] = await db
      .insert(usualSetup)
      .values({
        churchId,
        ministryId,
        sourceTemplateTimeBlockId: entry.sourceTemplateTimeBlockId,
        ...values,
      })
      .onConflictDoUpdate({
        target: [usualSetup.ministryId, usualSetup.sourceTemplateTimeBlockId],
        set: values,
      })
      .returning();
    if (!row) throw new Error('Usual setup upsert returned no row');

    return mapUsualSetup({ answer, staffing: row });
  }
}
