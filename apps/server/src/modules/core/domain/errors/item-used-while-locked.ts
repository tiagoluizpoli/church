import { DomainError } from '@lunalabs/building-blocks';
import type { ArchiveBlocker } from '../archive-blockers';

export interface ItemUsedWhileLockedErrorInput {
  /** The locked Module's own refusal code, worded in its error table. */
  code: string;
  blockers: ArchiveBlocker[];
}

/** A Role or Sector archive a locked Module refuses: its uses can't change now (spec #1552). */
export class ItemUsedWhileLockedError extends DomainError {
  readonly code: string;
  readonly blockers: ArchiveBlocker[];

  constructor({ code, blockers }: ItemUsedWhileLockedErrorInput) {
    super('The item is used where its Module is read-only');
    this.code = code;
    this.blockers = blockers;
  }
}
