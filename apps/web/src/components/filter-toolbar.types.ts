import type { ReactNode } from 'react';

export interface FilterToolbarProps {
  /** The filters `form`, laid out with `FILTER_TOOLBAR_FILTERS` and `FILTER_TOOLBAR_SEARCH`. */
  children: ReactNode;
  /** The page's action, e.g. Convidar pessoa; held on the right. */
  action?: ReactNode;
}
