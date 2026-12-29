import type { ObjectStorage } from '@lunalabs/file-storage';
import type { ChurchAccessLevel } from '../../authority/types';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { ResolvedActiveChurch } from './active-church-resolver';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type {
  ChurchMembershipComparison,
  ChurchMembershipRepository,
} from '@/modules/core/domain/contracts/infrastructure/church-membership.repository';

/** An application surface the caller may reach once that Church is Active — mirrors the nav-visibility signal `useCallerRoles` derives client-side, computed here per candidate Church instead of only the current one. */
export const APPLICATION_AREA_OPTIONS = ['dashboard', 'scheduling'] as const;
export type ApplicationArea = (typeof APPLICATION_AREA_OPTIONS)[number];
/** The area a Module serves has its name, and is available only while it is on. */
export const SCHEDULING_AREA = 'scheduling' satisfies ApplicationArea;

/** One Church Membership as the compare-access selector needs to present it (spec.md §1.5). */
export interface ChurchSelectionOption {
  churchId: ChurchId;
  name: string;
  timezone: string;
  accessLevel: ChurchAccessLevel;
  /** Whether the caller is this Church's Owner. */
  isOwner: boolean;
  availableAreas: ApplicationArea[];
  /** Public URL of the Church logo, or null when it has none (the app shows the platform logo then). */
  logoUrl: string | null;
  /** Travels for other channels; the app never renders it. */
  accentColor: string | null;
  lastOpenedAt: Date | null;
  /** The Main Address's "bairro, city/UF" that tells same-named Churches apart; null without an address. */
  locality: string | null;
}

export interface ListSelectableChurchesInput {
  userId: UserId;
}

export interface SelectActiveChurchInput {
  userId: UserId;
  churchId: ChurchId;
}

export interface GetChurchTimezoneInput {
  churchId: ChurchId;
}

/**
 * Read and write sides of the compare-access selector (spec.md §1.5): lists
 * every Church Membership a User can choose between, and records an explicit
 * choice. Entry-gate resolution itself (auto-select, "selection required",
 * "no membership") stays `IActiveChurchResolver`'s job — this composes it for
 * the one write path unique to an explicit pick.
 */
export interface IActiveChurchSelectionManager {
  listSelectableChurches(
    input: ListSelectableChurchesInput,
  ): Promise<ChurchSelectionOption[]>;
  /** Revalidates membership against `churchId` and records the Church as just-opened; throws NotFoundError for a Church the caller is not in, unknown ones included. Does not persist onto the session — the API boundary owns that. */
  selectActiveChurch(
    input: SelectActiveChurchInput,
  ): Promise<ResolvedActiveChurch>;
  /** The resolved Church's IANA Church Timezone, for the entry gate to hand the client once (ADR-0003). */
  getChurchTimezone(input: GetChurchTimezoneInput): Promise<string>;
}

export interface ToSelectionOptionInput {
  comparison: ChurchMembershipComparison;
  objectStorage: Pick<ObjectStorage, 'publicUrl'>;
  availableAreas: ApplicationArea[];
}

export interface DbActiveChurchSelectionManagerDependencies {
  membershipRepository: ChurchMembershipRepository;
  authorityManager: IAuthorityManager;
  activeChurchResolver: IActiveChurchResolver;
  churchRepository: ChurchRepository;
  objectStorage: Pick<ObjectStorage, 'publicUrl'>;
}
