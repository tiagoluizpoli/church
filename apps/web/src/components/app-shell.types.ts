import type * as React from 'react';
import type { CallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

export interface BreadcrumbSegmentOverride {
  segment: string;
  /** Null hides the segment's crumb. */
  label: string | null;
}

export interface AppShellProps {
  children: React.ReactNode;
  breadcrumbOverrides?: BreadcrumbSegmentOverride[];
  notificationBell: React.ReactNode;
}
export interface NavIconProps {
  className?: string;
}

export type NavGroup = 'home' | 'serving' | 'scheduling' | 'church';

export interface NavEntry {
  group: NavGroup;
  label: () => string;
  to: string;
  icon: React.ComponentType<NavIconProps>;
  isVisible: (capabilities: CallerCapabilities) => boolean;
}

export interface IsOpaqueIdSegmentInput {
  segment: string;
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
}

export interface GetSelectChurchDestinationInput {
  destination: string;
}

export interface NavListProps {
  groups: NavGroupModel[];
  pathname: string;
  variant: 'sidebar' | 'collapsed' | 'drawer';
  onNavigate?: () => void;
}

export interface NavGroupModel {
  group: NavGroup;
  entries: NavEntry[];
}

export interface ChurchNameProps {
  name: string | null;
}
