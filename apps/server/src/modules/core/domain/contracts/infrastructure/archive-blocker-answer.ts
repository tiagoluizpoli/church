import type { Instant } from '@lunalabs/time';
import type { ArchiveBlocker } from '../../archive-blockers';
import type { ChurchId } from '../../branded-ids/church-id';
import type { RoleId } from '../../branded-ids/role-id';
import type { SectorId } from '../../branded-ids/sector-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ListRoleArchiveBlockersInput {
  churchId: ChurchId;
  roleId: RoleId;
  /** Events ending after this Instant, including in-progress ones, block. */
  now: Instant;
  tx: TransactionContext;
}

export interface ListSectorArchiveBlockersInput {
  churchId: ChurchId;
  sectorId: SectorId;
  /** Requirements of Events ending after this moment block. */
  now: Instant;
  tx: TransactionContext;
}

/**
 * The archive blockers extension point (ADR-0022): a Module's answer to what
 * blocks archiving a Role or a Sector. Each answer runs inside the archive's
 * transaction, after its locks; Core combines the answers in injection order.
 * An integrity extension point, so it applies whatever the Module's state.
 */
export interface ArchiveBlockerAnswer {
  listRoleArchiveBlockers(
    input: ListRoleArchiveBlockersInput,
  ): Promise<ArchiveBlocker[]>;
  listSectorArchiveBlockers(
    input: ListSectorArchiveBlockersInput,
  ): Promise<ArchiveBlocker[]>;
}
