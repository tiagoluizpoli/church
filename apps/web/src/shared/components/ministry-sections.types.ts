import type { ComponentType, ReactNode, RefObject } from 'react';

export type MinistryTabPath =
  | '/app/ministries/$ministryId/operational'
  | '/app/ministries/$ministryId/members'
  | '/app/ministries/$ministryId/settings';

/** A Ministry page tab; the route puts them in order. */
export interface MinistryTab {
  to: MinistryTabPath;
  label: () => string;
  adminOnly?: boolean;
}

/** A step of the Ministry setup guide a Module contributes. */
export interface MinistryGuideStep {
  id: string;
  label: () => string;
}

export interface MinistryModuleHintProps {
  ministryId: string;
}

export type MinistrySettingsPath =
  | '/app/ministries/$ministryId/settings/general'
  | '/app/ministries/$ministryId/settings/scheduling';

/** One place in the list of a Ministry's Configurações. */
export interface MinistrySettingsEntry {
  to: MinistrySettingsPath;
  name: () => string;
}

/** What a Module adds of itself to that list; the route puts them in order. */
export interface MinistryModuleEntry extends MinistrySettingsEntry {
  /** Whether this Ministry uses the Module; undefined after a failed read, and counts as in use. */
  use: 'serving' | 'stopping' | 'stopped' | undefined;
  /** The list waits for it, so no Module changes groups in front of the person. */
  isPending: boolean;
  /** One line under the name, while the Ministry uses the Module. */
  Hint: ComponentType<MinistryModuleHintProps>;
}

export interface MinistrySettingsSurfaceProps {
  ministryId: string;
  /** The Ministry's own settings, for who may change them. */
  general: MinistrySettingsEntry | null;
  modules: MinistryModuleEntry[];
  children: ReactNode;
}

export interface MinistrySettingsListProps {
  ministryId: string;
  general: MinistrySettingsEntry | null;
  modules: MinistryModuleEntry[];
  /** Given where the list is opened by touch. */
  onChoose?: () => void;
}

export interface MinistrySettingsHeadingProps {
  id: string;
  name: string;
}

/** What the open entry's title needs to open the list where it has no room beside it. */
export interface MinistrySettingsContextValue {
  hasList: boolean;
  isListOpen: boolean;
  openList: () => void;
  titleRef: RefObject<HTMLButtonElement | null>;
}

export interface MinistryWorkspaceProps {
  ministryId: string;
  /** What the page is about, under the Ministry's name. */
  description: string;
  tabs: MinistryTab[];
  guideSteps: MinistryGuideStep[];
}
