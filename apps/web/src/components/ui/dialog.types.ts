import type { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import type * as React from 'react';

export type DialogContentProps = DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean;
  closeDisabled?: boolean;
  /** The × button's name, when the footer already has a "Close" of its own. */
  closeLabel?: string;
};

export type DialogFooterProps = React.ComponentProps<'div'> & {
  showCloseButton?: boolean;
};
