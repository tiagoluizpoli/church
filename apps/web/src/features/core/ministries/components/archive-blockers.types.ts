import type {
  ArchiveMinistry409,
  ArchiveMinistryRole409,
  ArchiveSector409,
} from '@/infrastructure/api/churchAPI.schemas';

/**
 * The blocker shape is shared by every archive 409; orval emits one copy per
 * route, inside the body that lists blockers (the Active Church hook's 409
 * lists none).
 */
export type ArchiveBlocker =
  | Extract<ArchiveMinistry409, { blockers: unknown }>['blockers'][number]
  | Extract<ArchiveMinistryRole409, { blockers: unknown }>['blockers'][number]
  | Extract<ArchiveSector409, { blockers: unknown }>['blockers'][number];

export type RemovableArchiveUse = NonNullable<
  | Extract<ArchiveMinistryRole409, { blockers: unknown }>['removable']
  | Extract<ArchiveSector409, { blockers: unknown }>['removable']
>[number];

export interface ArchiveBlockedBody {
  blockers?: ArchiveBlocker[];
  removable?: RemovableArchiveUse[];
}

export interface ArchiveErrorInput {
  error: unknown;
}

export interface BlockerItemProps {
  blocker: ArchiveBlocker;
}

export interface ArchiveBlockedWhileOffProps {
  /** What the archive was asked for. */
  item: 'role' | 'sector';
  blockers: ArchiveBlocker[];
}

export interface ArchiveBlockerListProps extends ArchiveBlockedWhileOffProps {
  heading: string;
}

export interface UseArchiveDialogClassInput {
  blockers?: ArchiveBlocker[];
  removable?: RemovableArchiveUse[];
}

export interface ArchiveRemovableWarningProps {
  item: 'role' | 'sector';
  removable: RemovableArchiveUse[];
}
