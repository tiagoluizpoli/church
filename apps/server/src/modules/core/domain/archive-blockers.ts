/**
 * Where an item still in use blocks its archive, as typed locations the web
 * links to (never parsed from a localized message).
 */
/** A Cycle whose not-yet-ended Event the Ministry still participates in. */
export interface CycleArchiveBlocker {
  kind: 'cycle';
  ministryId: string;
  ministryName: string;
  cycleId: string;
  cycleName: string;
  /** An answer holds the Ministry in some unended Event: it leaves only when that ends. */
  held: boolean;
}

export interface RequirementArchiveBlocker {
  kind: 'requirement';
  ministryId: string;
  ministryName: string;
  cycleId: string;
  cycleName: string;
  eventId: string;
  eventTimeBlockId: string;
}

export interface UsualSetupArchiveBlocker {
  kind: 'usual_setup';
  ministryId: string;
  ministryName: string;
  templateTimeBlockId: string;
}

export type ArchiveBlocker =
  | CycleArchiveBlocker
  | RequirementArchiveBlocker
  | UsualSetupArchiveBlocker;

/** A Ministry whose Configuração padrão loses the item's headcount lines on a confirmed archive. */
export interface RemovableArchiveUse {
  ministryId: string;
  ministryName: string;
}

/** A Module's answer: what blocks the archive, and what a confirmed one removes. */
export interface ArchiveUses {
  blockers: ArchiveBlocker[];
  /** Only while the Module is off: the one place an off Module's data changes (spec #1550 §14). */
  removable: RemovableArchiveUse[];
  /**
   * Only while the Module is locked and the item is in a Configuração padrão it
   * can't change then (spec #1552): the Module's refusal code. Core refuses
   * with it, every blocker in the body, and removes nothing.
   */
  lockedCode?: string;
}
