import type { HeldAnywhere } from '@lunalabs/permissions';
import type * as React from 'react';
import type { BreadcrumbSegmentOverride } from '@/shared/components/breadcrumb-segment-override.types';
import type { CallerAccess } from '@/shared/hooks/caller-access.types';
import type { CallerCapabilitiesState } from '@/shared/hooks/use-caller-capabilities.types';
import type { SwitchableModule } from '@/shared/utils/module-state.types';

export type { BreadcrumbSegmentOverride } from '@/shared/components/breadcrumb-segment-override.types';

export interface AppShellProps {
  children: React.ReactNode;
  breadcrumbOverrides?: BreadcrumbSegmentOverride[];
  notificationBell: React.ReactNode;
  /** What the shell says under its top bar: the Grace Period and Lock notices. */
  notice?: React.ReactNode;
}
export interface NavIconProps {
  className?: string;
}

export interface NavEntry {
  label: () => string;
  to: string;
  icon: React.ComponentType<NavIconProps>;
  /** Asks the rules where the page's permission is held: the menu is about places. */
  isVisible: (access: CallerAccess) => HeldAnywhere;
}

/** A heading over its items. `id` is a stable English key (folding persists on it). */
export interface NavGroupNode {
  id: string;
  label: () => string;
  level: 1 | 2;
  children: NavNode[];
}

export type NavNode = NavEntry | NavGroupNode;

export type BuildNavTreeInput = Pick<
  CallerCapabilitiesState,
  'access' | 'modulesOn'
>;

/** A Module: the caller's own items ("mine") and the managing items ("manage"). */
export interface NavModule {
  id: string;
  label: () => string;
  module: SwitchableModule;
  mine: NavEntry[];
  manage: NavEntry[];
}

export interface SplitByManageInput {
  /** The group's `id`, which names its Gerenciar sub-group. */
  groupId: string;
  top: NavEntry[];
  manage: NavEntry[];
  access: CallerAccess;
}

/** One rail slot: an item (with its sub-group, if any) or a separator line. */
export type RailSlot =
  | { kind: 'item'; entry: NavEntry; subGroup: string | null }
  | { kind: 'rule'; strong: boolean };

export interface RailWalkInput {
  nodes: NavNode[];
  /** The level-2 heading the items sit under, if any. */
  subGroup: string | null;
}

export interface IsOpaqueIdSegmentInput {
  segment: string;
}

export interface HoldsCurrentPageInput {
  group: NavGroupNode;
  pathname: string;
}

export interface FoldedOffPathInput {
  nodes: NavNode[];
  pathname: string;
}

/** The open phone menu: its page, and the groups folded or unfolded by hand. */
export interface DrawerMenuState {
  pathname: string;
  choices: Record<string, boolean>;
}

/** Adds the group id when absent, removes it when present. */
export interface ToggleIdInput {
  ids: string[];
  id: string;
}

export interface IsEntryActiveInput {
  pathname: string;
  entry: NavEntry;
}

export interface ResolveBreadcrumbLabelInput {
  segment: string;
  overridesBySegment: Map<string, string | null>;
}

export interface BreadcrumbItemModel {
  /** Unique within the trail: two crumbs may share a `to`. */
  key: string;
  label: string;
  to: string;
  isLast: boolean;
  /** False for a crumb that names where you are without navigating. */
  linked: boolean;
  /** A name from the data (a Ministry, an Event), cut when the top bar is narrow. */
  named?: boolean;
}

export interface GetSelectChurchDestinationInput {
  destination: string;
}

/** The desktop sidebar as it was left: folded group ids and the icon rail. */
export interface NavMemory {
  folded: string[];
  collapsed: boolean;
}

export interface NavListProps {
  nodes: NavNode[];
  pathname: string;
  variant: 'sidebar' | 'collapsed' | 'drawer';
  /** Ids of the folded groups (ignored by the rail). */
  folded: string[];
  onToggleGroup: (id: string) => void;
  onNavigate?: () => void;
}

export interface NavTreeProps {
  nodes: NavNode[];
  pathname: string;
  variant: 'sidebar' | 'drawer';
  folded: string[];
  onToggleGroup: (id: string) => void;
  onNavigate?: () => void;
}

export interface NavItemLinkProps {
  entry: NavEntry;
  pathname: string;
  variant: 'sidebar' | 'drawer';
  onNavigate?: () => void;
}

export interface ChurchNameProps {
  name: string | null;
}

export interface UnlistedPage {
  pattern: RegExp;
  name: () => string;
}

export interface UnlistedPageNameInput {
  pathname: string;
}
