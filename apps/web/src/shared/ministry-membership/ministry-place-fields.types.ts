import type { ReactNode } from 'react';

/** How a person serves in a Ministry: one of its volunteers, or one of its leaders. */
export type MinistryPlaceLevel = 'volunteer' | 'leader';

/** A Ministry the person can be placed in. */
export interface MinistryPlaceOption {
  id: string;
  name: string;
}

/** A Role the person holds although it was archived: shown so it can be dropped, never offered again. */
export interface HeldArchivedRole {
  id: string;
  name: string;
}

/** The Ministry field, for a context that does not fix it already. */
export interface MinistryPlaceMinistryChoice {
  /** There is only one to choose, so it is read, not picked. */
  fixed?: boolean;
  /** The server's list, already ordered. */
  options: MinistryPlaceOption[];
  onChange: (ministryId: string) => void;
  label: string;
  placeholder: string;
  /** Shown under the field and marked invalid. */
  error?: string;
}

/**
 * The level field:
 * - `choose`: the caller picks between two described options;
 * - `announce`: fixed by who is placing the person, said in one line;
 * - `held`: not edited here and not shown, it only says whether Roles may be empty.
 */
export type MinistryPlaceLevelField =
  | {
      mode: 'choose';
      value: MinistryPlaceLevel;
      onChange: (level: MinistryPlaceLevel) => void;
    }
  | { mode: 'announce' | 'held'; value: MinistryPlaceLevel };

export interface MinistryPlaceRolesField {
  value: string[];
  onChange: (roleIds: string[]) => void;
  heldArchived?: HeldArchivedRole[];
  /** The rule line's id, so a disabled submit can point at it. */
  hintId?: string;
  /** Shown under the Roles and marked invalid. */
  error?: string;
  /** Follows the "no Roles yet" line, such as a link to create them. */
  emptyAction?: ReactNode;
}

export interface MinistryPlaceFieldsProps {
  /** The Ministry whose Roles are offered; empty until one is picked. */
  ministryId: string;
  /** Leave out when the context already fixes the Ministry (inside it, or on its card). */
  ministry?: MinistryPlaceMinistryChoice;
  level: MinistryPlaceLevelField;
  roles: MinistryPlaceRolesField;
  /** Placed under the fields, such as the refusal of a save. */
  children?: ReactNode;
}

export interface LevelChoiceProps {
  value: MinistryPlaceLevel;
  onChange: (level: MinistryPlaceLevel) => void;
}

export interface LevelHintInput {
  level: MinistryPlaceLevel;
  /** Scheduling is off in the Church: no word on schedules. */
  schedulingOff: boolean;
}

export interface RoleFieldProps {
  ministryId: string;
  roles: MinistryPlaceRolesField;
  legend: string;
  /** Roles may be empty: a Ministry leader. */
  optional: boolean;
}

export interface MinistryFieldProps {
  ministryId: string;
  ministry: MinistryPlaceMinistryChoice;
}
