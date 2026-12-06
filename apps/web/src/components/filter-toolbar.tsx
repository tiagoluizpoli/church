import './filter-toolbar.css';
import type { FilterToolbarProps } from './filter-toolbar.types';

/** The class of the filters `form` inside a `FilterToolbar`. */
export const FILTER_TOOLBAR_FILTERS = 'filter-toolbar__filters';
/** The class of the search field's wrapper: full width on a phone, a fixed readable width from md. */
export const FILTER_TOOLBAR_SEARCH = 'filter-toolbar__search';

/**
 * A list page's one toolbar row: the filters on the left, wrapping onto a second line when narrow, and the page's
 * action on the right. On a phone the filters stack in two columns and the action sits right-aligned below them.
 */
export function FilterToolbar({ children, action }: FilterToolbarProps) {
  return (
    <div data-slot="filter-toolbar" className="filter-toolbar">
      {children}
      {action ? <div className="filter-toolbar__action">{action}</div> : null}
    </div>
  );
}
