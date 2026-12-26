import {
  actuallyServes,
  cycle,
  event,
  eventTimeBlock,
  ministry,
  notification,
  sector,
} from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { fromDate, nowAsDate, toDate } from '@lunalabs/time';
import {
  and,
  asc,
  count,
  eq,
  exists,
  ilike,
  inArray,
  isNull,
  max,
  notExists,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import type { CycleId } from '../../domain/branded-ids/cycle-id';
import type { MinistryId } from '../../domain/branded-ids/ministry-id';
import type {
  ArchiveMinistryRecordInput,
  CreateMinistryRecordInput,
  GetMinistryByIdInput,
  ListMinistriesByChurchInput,
  ListMinistriesNamedInNotificationsInput,
  ListMinistriesNeedingReviewInput,
  ListMinistryPageInput,
  ListUnendedParticipationCyclesInput,
  ListVisibleMinistriesInput,
  LockActiveMinistryInput,
  MinistryPageRecord,
  MinistryRepository,
  ParticipationCycle,
  RenameMinistryRecordInput,
} from '../../domain/contracts/infrastructure/ministry.repository';
import type { MinistryReviewAnswer } from '../../domain/contracts/infrastructure/ministry-review-answer';
import type {
  Ministry,
  MinistryListCounts,
} from '../../domain/entities/ministry';
import { MinistryNameInUseError } from '../../domain/errors/ministry-name-in-use';
import {
  decodeMinistryListCursor,
  encodeMinistryListCursor,
} from '../../domain/ministry-list-cursor';
import { isModuleOn } from '../../domain/module-state';
import { mapMinistry } from '../mappers/ministry.mapper';
import type {
  DrizzleMinistryRepositoryInput,
  NeedsReviewInput,
  RefuseNameInUseInput,
} from './drizzle-ministry.repository.types';
import {
  containsPattern,
  getClient,
  isValidUuid,
  withChurchIsolation,
} from './helpers';
import { permissionFilter } from './permission-filter';
import { isUniqueViolation } from './unique-violation';
import { workUnderWay } from './work-under-way';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const ACTIVE_NAME_CONSTRAINT = 'ministry_church_active_name_idx';

const NO_MINISTRIES: MinistryListCounts = { total: 0, review: 0, noSectors: 0 };

function countWhere(condition: SQL) {
  return sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
}

/** The Church's active Ministries the caller may see. */
function activeAndVisible({ churchId, visibleTo }: ListVisibleMinistriesInput) {
  return and(
    withChurchIsolation({ table: ministry, churchId }),
    isNull(ministry.deletedAt),
    permissionFilter({
      ...visibleTo,
      table: ministry,
      columns: { churchId: 'churchId', ministryId: 'id' },
    }),
  );
}

/** The active-name index refusal, including races, as the domain conflict. */
async function refuseNameInUse<T>({
  write,
}: RefuseNameInUseInput<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    if (isUniqueViolation({ error, constraint: ACTIVE_NAME_CONSTRAINT })) {
      throw new MinistryNameInUseError();
    }
    throw error;
  }
}

export class DrizzleMinistryRepository implements MinistryRepository {
  constructor({ db, reviewAnswers }: DrizzleMinistryRepositoryInput) {
    this.db = db;
    this.reviewAnswers = reviewAnswers;
  }

  private readonly db: AnyDrizzleDb;
  private readonly reviewAnswers: MinistryReviewAnswer[];

  /** Whether the answer of any Module that is on flags the outer query's `ministry` row. */
  private needsReview({ churchId, modulesOn }: NeedsReviewInput): SQL {
    const conditions = this.reviewAnswers
      .filter(({ module }) => isModuleOn({ module, modulesOn }))
      .map(
        // The domain brands the condition opaque; infrastructure built it as SQL.
        (answer) => answer.needsReview({ churchId }) as unknown as SQL,
      );
    return or(...conditions) ?? sql`false`;
  }

  async getById({ churchId, id, tx }: GetMinistryByIdInput): Promise<Ministry> {
    if (!isValidUuid(id)) {
      throw new NotFoundError(`Ministry not found: ${id}`);
    }
    const db = getClient({ db: this.db, tx });
    const [row] = await db
      .select()
      .from(ministry)
      .where(eq(ministry.id, id))
      .limit(1);
    if (!row || row.churchId !== churchId)
      throw new NotFoundError(`Ministry not found: ${id}`);
    return mapMinistry(row);
  }

  async listNamedInNotifications({
    userId,
    churchId,
    tx,
  }: ListMinistriesNamedInNotificationsInput) {
    const client = getClient({ db: this.db, tx });
    return client
      .select({ id: ministry.id, name: ministry.name })
      .from(ministry)
      .where(
        and(
          eq(ministry.churchId, churchId),
          exists(
            client
              .select({ id: notification.id })
              .from(notification)
              .where(
                and(
                  eq(notification.userId, userId),
                  eq(notification.churchId, churchId),
                  sql`${notification.ministryIds} @> array[${ministry.id}]`,
                ),
              ),
          ),
        ),
      )
      .orderBy(asc(ministry.name), asc(ministry.id));
  }

  async listByChurch({
    churchId,
    ids,
    tx,
  }: ListMinistriesByChurchInput): Promise<Ministry[]> {
    if (ids?.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .select()
      .from(ministry)
      .where(
        and(
          withChurchIsolation({ table: ministry, churchId }),
          isNull(ministry.deletedAt),
          ids ? inArray(ministry.id, ids) : undefined,
        ),
      )
      .orderBy(asc(sql`lower(${ministry.name})`), asc(ministry.id));
    return rows.map(mapMinistry);
  }

  async listVisible({
    churchId,
    visibleTo,
  }: ListVisibleMinistriesInput): Promise<Ministry[]> {
    const rows = await this.db
      .select()
      .from(ministry)
      .where(activeAndVisible({ churchId, visibleTo }))
      .orderBy(asc(sql`lower(${ministry.name})`), asc(ministry.id));
    return rows.map(mapMinistry);
  }

  async listPage({
    churchId,
    modulesOn,
    visibleTo,
    search,
    status,
    cursor,
    limit,
  }: ListMinistryPageInput): Promise<MinistryPageRecord> {
    const client = getClient({ db: this.db });
    const inScope = activeAndVisible({ churchId, visibleTo });
    const needsReview = this.needsReview({ churchId, modulesOn });
    const withoutSectors = notExists(
      client
        .select({ id: sector.id })
        .from(sector)
        .where(
          and(eq(sector.ministryId, ministry.id), isNull(sector.archivedAt)),
        ),
    );
    // Header totals for the whole scope; the filters and cursor never apply.
    // list-order: aggregate header totals: one row
    const [counts] = await client
      .select({
        total: count(),
        review: countWhere(needsReview),
        noSectors: countWhere(withoutSectors),
      })
      .from(ministry)
      .where(inScope);

    const position = cursor ? decodeMinistryListCursor({ cursor }) : undefined;
    const sortName = sql`lower(${ministry.name})`;
    const rows = await client
      .select()
      .from(ministry)
      .where(
        and(
          inScope,
          search
            ? ilike(ministry.name, containsPattern({ value: search }))
            : undefined,
          status === 'review' ? needsReview : undefined,
          status === 'no-sectors' ? withoutSectors : undefined,
          position &&
            sql`(${sortName}, ${ministry.id}) > (lower(${position.name}), ${position.id}::uuid)`,
        ),
      )
      .orderBy(asc(sortName), asc(ministry.id))
      .limit(limit + 1);
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      ministries: page.map(mapMinistry),
      nextCursor:
        rows.length > limit && last
          ? encodeMinistryListCursor({ name: last.name, id: last.id })
          : undefined,
      counts: counts ?? NO_MINISTRIES,
    };
  }

  async listNeedingReviewIds({
    churchId,
    modulesOn,
    ministryIds,
  }: ListMinistriesNeedingReviewInput): Promise<MinistryId[]> {
    if (ministryIds.length === 0) return [];
    const client = getClient({ db: this.db });
    const rows = await client
      .select({ id: ministry.id })
      .from(ministry)
      .where(
        and(
          withChurchIsolation({ table: ministry, churchId }),
          inArray(ministry.id, ministryIds),
          this.needsReview({ churchId, modulesOn }),
        ),
      )
      .orderBy(asc(ministry.id));
    return rows.map((row) => row.id as MinistryId);
  }

  async create({
    churchId,
    name,
    tx,
  }: CreateMinistryRecordInput): Promise<Ministry> {
    const insert = getClient({ db: this.db, tx })
      .insert(ministry)
      .values({ churchId, name })
      .returning();
    const [row] = await refuseNameInUse({ write: insert });
    if (!row) throw new Error('Ministry insert failed');
    return mapMinistry(row);
  }

  async rename({
    churchId,
    ministryId,
    name,
    tx,
  }: RenameMinistryRecordInput): Promise<Ministry> {
    if (!isValidUuid(ministryId)) {
      throw new NotFoundError(`Ministry not found: ${ministryId}`);
    }
    const update = getClient({ db: this.db, tx })
      .update(ministry)
      .set({ name, updatedAt: nowAsDate() })
      .where(
        and(
          eq(ministry.id, ministryId),
          withChurchIsolation({ table: ministry, churchId }),
          isNull(ministry.deletedAt),
        ),
      )
      .returning();
    const [row] = await refuseNameInUse({ write: update });
    if (!row) throw new NotFoundError(`Ministry not found: ${ministryId}`);
    return mapMinistry(row);
  }

  async lockActive({
    churchId,
    ministryId,
    strength,
    tx,
  }: LockActiveMinistryInput): Promise<Ministry> {
    if (!isValidUuid(ministryId)) {
      throw new NotFoundError(`Ministry not found: ${ministryId}`);
    }
    // A child insert's foreign key already waits for archive's FOR UPDATE, but
    // its earlier read of the Ministry as active would be stale; the explicit
    // lock re-reads it after a concurrent archive commits.
    const [row] = await getClient({ db: this.db, tx })
      .select()
      .from(ministry)
      .where(
        and(
          eq(ministry.id, ministryId),
          withChurchIsolation({ table: ministry, churchId }),
          isNull(ministry.deletedAt),
        ),
      )
      .for(strength)
      .limit(1);
    if (!row) throw new NotFoundError(`Ministry not found: ${ministryId}`);
    return mapMinistry(row);
  }

  async listUnendedParticipationCycles({
    churchId,
    ministryId,
    now,
    tx,
  }: ListUnendedParticipationCyclesInput): Promise<ParticipationCycle[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({
        cycleId: cycle.id,
        cycleName: cycle.name,
        lastEnd: max(event.end),
      })
      .from(actuallyServes)
      .innerJoin(
        eventTimeBlock,
        eq(eventTimeBlock.id, actuallyServes.eventTimeBlockId),
      )
      .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
      .innerJoin(cycle, eq(cycle.id, event.cycleId))
      .where(workUnderWay({ churchId, ministryId, now }))
      .groupBy(cycle.id, cycle.name)
      .orderBy(asc(cycle.name), asc(cycle.id));
    return rows.map((row) => ({
      cycleId: row.cycleId as CycleId,
      cycleName: row.cycleName,
      // A group has at least one Event, so it has an end.
      lastEnd: fromDate({ date: row.lastEnd as Date }),
    }));
  }

  async archive({
    churchId,
    ministryId,
    archivedAt,
    tx,
  }: ArchiveMinistryRecordInput): Promise<void> {
    const date = toDate({ instant: archivedAt });
    await getClient({ db: this.db, tx })
      .update(ministry)
      .set({ deletedAt: date, updatedAt: date })
      .where(
        and(
          eq(ministry.id, ministryId),
          withChurchIsolation({ table: ministry, churchId }),
        ),
      );
  }
}
