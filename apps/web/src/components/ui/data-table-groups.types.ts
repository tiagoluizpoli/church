import type { ReactNode } from 'react';

export interface GroupedGroupRow<L> {
  kind: 'group';
  /** Unique within the list: the keys of every enclosing level, joined. */
  key: string;
  /** 0 for the outermost level. */
  depth: number;
  /** Keys of the enclosing groups, outermost first; folding any hides it. */
  path: string[];
  /** The group's first leaf, which carries its labels. */
  leaf: L;
  /** Leaves inside it. */
  count: number;
  /** Folded on screen; set per render so react-aria re-renders the row. */
  isCollapsed?: boolean;
}

export interface GroupedLeafRow<L> {
  kind: 'leaf';
  key: string;
  /** How many groups it sits in. */
  depth: number;
  path: string[];
  leaf: L;
}

export type GroupedRow<L> = GroupedGroupRow<L> | GroupedLeafRow<L>;

export interface GroupLeavesInput<L> {
  /** Already in display order: a group starts wherever its key changes. */
  leaves: L[];
  /** One key per level, outermost first. */
  levels: ((leaf: L) => string)[];
  leafKey: (leaf: L) => string;
}

export interface UseGroupCollapseInput {
  /** Group keys folded on first render. */
  defaultCollapsed?: Iterable<string>;
}

export interface VisibleRowsInput<L> {
  rows: GroupedRow<L>[];
}

export interface LeafRowClassNameInput {
  step: number;
  selected: boolean;
  extra?: string;
}

export interface LeafIndentInput {
  depth: number;
  nested?: boolean;
}

export interface GroupedRowPropsInput<L> {
  /** Classes for a group row; defaults to `groupWeight` and `text-sm`. */
  groupClassName?: (row: GroupedGroupRow<L>) => string | undefined;
  /** Extra classes for a leaf row. */
  leafClassName?: (row: GroupedLeafRow<L>) => string | undefined;
  /** Leaves sit one step deeper than their group's label (see `leafIndentStep`). */
  nestLeaves?: boolean;
  /** The leaf the page has open; painted inset, its other cues (aria-current, weight) stay the caller's. */
  isSelected?: (row: GroupedLeafRow<L>) => boolean;
}

export interface GroupRowLabelProps<L> {
  item: GroupedGroupRow<L>;
  label: ReactNode;
  /** Plain-text name for the fold button's label. */
  name: string;
  /** False renders the label alone, with no fold button or count. */
  collapsible?: boolean;
  onToggle?: (key: string) => void;
  /** Extra classes for the fold button. */
  buttonClassName?: string;
}

export interface MobileGroupHeadingProps<L> {
  item: GroupedGroupRow<L>;
  label: ReactNode;
  collapsible?: boolean;
  onToggle?: (key: string) => void;
  /** Heading classes; defaults to `groupWeight` plus `text-sm`. */
  className?: string;
  /** Draw the tree rails of its enclosing groups. */
  rails?: boolean;
  /** Heading level of the outermost group: the next under the page's last heading. */
  headingLevel?: 2 | 3 | 4;
}
