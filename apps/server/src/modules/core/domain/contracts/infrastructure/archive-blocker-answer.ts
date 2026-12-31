import type { Instant } from '@lunalabs/time';
import type { ArchiveUses } from '../../archive-blockers';
import type { ChurchId } from '../../branded-ids/church-id';
import type { RoleId } from '../../branded-ids/role-id';
import type { SectorId } from '../../branded-ids/sector-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ListRoleArchiveBlockersInput {
  churchId: ChurchId;
  roleId: RoleId;
  /** Events ending after this Instant, including in-progress ones, block. */
  now: Instant;
  /** Whether the answering Module is on in the Church, read in `tx`. */
  moduleOn: boolean;
  tx: TransactionContext;
}

export interface ListSectorArchiveBlockersInput {
  churchId: ChurchId;
  sectorId: SectorId;
  /** Requirements of Events ending after this moment block. */
  now: Instant;
  /** Whether the answering Module is on in the Church, read in `tx`. */
  moduleOn: boolean;
  tx: TransactionContext;
}

export interface RemoveRoleUsesInput {
  churchId: ChurchId;
  roleId: RoleId;
  tx: TransactionContext;
}

export interface RemoveSectorUsesInput {
  churchId: ChurchId;
  sectorId: SectorId;
  tx: TransactionContext;
}

/**
 * The archive blockers extension point (ADR-0022): a Module's answer to what
 * blocks archiving a Role or a Sector. Each answer runs inside the archive's
 * transaction, after its locks; Core combines the answers in injection order.
 * Blockers apply whatever the Module's state; only an off Module, or one the
 * Ministry stopped using, may answer uses as removable, which a confirmed
 * archive then removes through it.
 */
export interface ArchiveBlockerAnswer {
  /** The Module that answers. */
  readonly module: string;
  listRoleArchiveBlockers(
    input: ListRoleArchiveBlockersInput,
  ): Promise<ArchiveUses>;
  listSectorArchiveBlockers(
    input: ListSectorArchiveBlockersInput,
  ): Promise<ArchiveUses>;
  /** Removes what it answered as removable, in the archive's `tx`. */
  removeRoleUses(input: RemoveRoleUsesInput): Promise<void>;
  removeSectorUses(input: RemoveSectorUsesInput): Promise<void>;
}
