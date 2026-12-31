import { sector } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { nowAsDate } from '@lunalabs/time';
import { and, asc, count, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { MinistryId } from '../../domain/branded-ids/ministry-id';
import type { SectorId } from '../../domain/branded-ids/sector-id';
import type {
  CountActiveSectorsByMinistryInput,
  CreateSectorRecordInput,
  GetSectorInput,
  ListSectorsByMinistryInput,
  LockActiveSectorsInput,
  RenameSectorRecordInput,
  SectorArchiveInput,
  SectorRepository,
} from '../../domain/contracts/infrastructure/sector.repository';
import type { Sector } from '../../domain/entities/sector';
import { SectorNameInUseError } from '../../domain/errors/sector-name-in-use';
import { mapSector } from '../mappers/sector.mapper';
import type {
  ActiveSectorInput,
  DrizzleSectorRepositoryInput,
  RefuseNameInUseInput,
} from './drizzle-sector.repository.types';
import { getClient, isValidUuid, withChurchIsolation } from './helpers';
import { isUniqueViolation } from './unique-violation';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const ACTIVE_NAME_CONSTRAINT = 'sector_ministry_active_name_idx';

/** The active-name index refusal, including races, as the domain conflict. */
async function refuseNameInUse<T>({
  write,
}: RefuseNameInUseInput<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    if (isUniqueViolation({ error, constraint: ACTIVE_NAME_CONSTRAINT })) {
      throw new SectorNameInUseError();
    }
    throw error;
  }
}

function activeSector({ churchId, ministryId, sectorId }: ActiveSectorInput) {
  return and(
    eq(sector.id, sectorId),
    withChurchIsolation({ table: sector, churchId }),
    eq(sector.ministryId, ministryId),
    isNull(sector.archivedAt),
  );
}

export class DrizzleSectorRepository implements SectorRepository {
  constructor({ db }: DrizzleSectorRepositoryInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  async listByMinistry(input: ListSectorsByMinistryInput): Promise<Sector[]> {
    const rows = await getClient({ db: this.db, tx: input.tx })
      .select()
      .from(sector)
      .where(
        and(
          withChurchIsolation({ table: sector, churchId: input.churchId }),
          eq(sector.ministryId, input.ministryId),
          isNull(sector.archivedAt),
        ),
      )
      .orderBy(asc(sql`lower(${sector.name})`), asc(sector.id));
    return rows.map(mapSector);
  }

  async countActiveByMinistry({
    churchId,
    ministryIds,
  }: CountActiveSectorsByMinistryInput): Promise<Map<MinistryId, number>> {
    if (ministryIds.length === 0) return new Map();
    // list-order: grouped counts read into a Map by ministry
    const rows = await this.db
      .select({ ministryId: sector.ministryId, total: count() })
      .from(sector)
      .where(
        and(
          withChurchIsolation({ table: sector, churchId }),
          inArray(sector.ministryId, ministryIds),
          isNull(sector.archivedAt),
        ),
      )
      .groupBy(sector.ministryId);
    return new Map(
      rows.map((row) => [row.ministryId as MinistryId, row.total]),
    );
  }

  async getById(input: GetSectorInput): Promise<Sector> {
    if (!isValidUuid(input.sectorId)) {
      throw new NotFoundError(`Sector not found: ${input.sectorId}`);
    }
    // list-order: one sector by primary key
    const [row] = await getClient({ db: this.db, tx: input.tx })
      .select()
      .from(sector)
      .where(
        and(
          eq(sector.id, input.sectorId),
          withChurchIsolation({ table: sector, churchId: input.churchId }),
        ),
      );
    if (!row) throw new NotFoundError(`Sector not found: ${input.sectorId}`);
    return mapSector(row);
  }

  async lockActive({
    churchId,
    ministryId,
    sectorIds,
    tx,
  }: LockActiveSectorsInput): Promise<Set<SectorId>> {
    const ids = sectorIds.filter((id) => isValidUuid(id));
    if (ids.length === 0) return new Set();
    // list-order: locks sectors and reads them into a Set
    const rows = await getClient({ db: this.db, tx })
      .select({ id: sector.id })
      .from(sector)
      .where(
        and(
          inArray(sector.id, ids),
          withChurchIsolation({ table: sector, churchId }),
          eq(sector.ministryId, ministryId),
          isNull(sector.archivedAt),
        ),
      )
      .for('share');
    return new Set(rows.map((row) => row.id as SectorId));
  }

  async create({
    churchId,
    ministryId,
    name,
    tx,
  }: CreateSectorRecordInput): Promise<Sector> {
    const insert = getClient({ db: this.db, tx })
      .insert(sector)
      .values({ churchId, ministryId, name })
      .returning();
    const [row] = await refuseNameInUse({ write: insert });
    if (!row) throw new Error('Sector insert failed');
    return mapSector(row);
  }

  async rename({
    churchId,
    ministryId,
    sectorId,
    name,
    tx,
  }: RenameSectorRecordInput): Promise<Sector> {
    if (!isValidUuid(sectorId)) {
      throw new NotFoundError(`Sector not found: ${sectorId}`);
    }
    const update = getClient({ db: this.db, tx })
      .update(sector)
      .set({ name })
      .where(activeSector({ churchId, ministryId, sectorId }))
      .returning();
    const [row] = await refuseNameInUse({ write: update });
    if (!row) throw new NotFoundError(`Sector not found: ${sectorId}`);
    return mapSector(row);
  }

  async lockActiveForArchive({
    churchId,
    ministryId,
    sectorId,
    tx,
  }: SectorArchiveInput): Promise<Sector> {
    if (!isValidUuid(sectorId)) {
      throw new NotFoundError(`Sector not found: ${sectorId}`);
    }
    // FOR UPDATE conflicts with the FOR SHARE of `lockActive` and the FK
    // KEY SHARE of a requirement insert, so concurrent new use serializes here.
    // list-order: locks one sector by primary key
    const [row] = await getClient({ db: this.db, tx })
      .select()
      .from(sector)
      .where(activeSector({ churchId, ministryId, sectorId }))
      .for('update');
    if (!row) throw new NotFoundError(`Sector not found: ${sectorId}`);
    return mapSector(row);
  }

  async markArchived({
    churchId,
    ministryId,
    sectorId,
    tx,
  }: SectorArchiveInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(sector)
      .set({ archivedAt: nowAsDate() })
      .where(activeSector({ churchId, ministryId, sectorId }));
  }
}
