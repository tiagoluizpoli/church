import type * as React from 'react';

export type WorkspacePageProps = React.ComponentProps<'div'>;

export interface WorkspaceIntroPanelProps {
  aside?: React.ReactNode;
  autoFocusTitle?: boolean;
  children?: React.ReactNode;
  className?: string;
  description?: string;
  title: string;
  titleTestId?: string;
  /** Lets another page's element morph into this title (same-document View Transition). */
  titleViewTransitionName?: string;
  /** Lets another page's element morph into the whole panel. */
  panelViewTransitionName?: string;
}
