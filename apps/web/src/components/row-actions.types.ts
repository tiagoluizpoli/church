import type { ReactElement, ReactNode } from 'react';

export interface RowActionsProps {
  children: ReactNode;
  className?: string;
  /** A named DESIGN.md exception that shows text actions (listed in tests/setup/row-actions-standard). */
  exception?: 'schedules';
}

export interface RowViewActionProps {
  /** The full accessible name, naming the record ("Ver Ana Souza"); the tooltip says just "Ver". */
  label: string;
  /** The link that opens the record, e.g. `<Link to="…" params={…} />`; it renders as the eye icon button. */
  render: ReactElement;
}

export interface RowActionsMenuProps {
  /** The accessible name of the ⋯ trigger, naming the record. */
  label: string;
  /** `DropdownMenuItem`s, or a status line while they load. */
  children: ReactNode;
  /** Controlled open state, for a menu that loads its items only once it opens. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}
