import type { ScrollArea as ScrollAreaPrimitive } from '@base-ui/react/scroll-area';
import type { Ref } from 'react';

export type ScrollbarOrientation = NonNullable<
  ScrollAreaPrimitive.Scrollbar.Props['orientation']
>;

export interface ScrollAreaProps extends ScrollAreaPrimitive.Root.Props {
  viewportClassName?: string;
  viewportRef?: Ref<HTMLDivElement>;
  viewportTestId?: string;
  /** -1 keeps a scroll body out of the tab order when its controls scroll it. */
  viewportTabIndex?: number;
  /** Re-measure the scrollbar when the content changes size (tabs, filters),
   * not only when the viewport does. For vertical scroll bodies. */
  observeContent?: boolean;
  scrollbarOrientation?: ScrollbarOrientation;
  scrollbarClassName?: string;
}
