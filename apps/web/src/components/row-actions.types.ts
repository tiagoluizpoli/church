import type { ReactElement, ReactNode } from 'react';

export interface RowActionsProps {
  children: ReactNode;
  className?: string;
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
  /** `DropdownMenuItem`s. */
  children: ReactNode;
}
