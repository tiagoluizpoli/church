import { m } from '@church/i18n/messages';
import { EyeIcon, MoreHorizontal } from 'lucide-react';
import type {
  RowActionsMenuProps,
  RowActionsProps,
  RowViewActionProps,
} from './row-actions.types';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

// The row-actions standard (DESIGN.md, Lists & Tables): a row ends with the eye that opens the record, then the ⋯
// menu with the rest, right-aligned. Both are ghost icon buttons, 44px on a phone.
const ICON_BUTTON = 'max-md:size-11';

/** The trailing actions of a table row or a phone card. */
export function RowActions({
  children,
  className,
  exception,
}: RowActionsProps) {
  return (
    <div
      data-slot="row-actions"
      data-row-actions-exception={exception}
      className={cn('flex shrink-0 items-center justify-end gap-1', className)}
    >
      {children}
    </div>
  );
}

/** The eye icon button that opens the row's record, with a "Ver" tooltip. */
export function RowViewAction({ label, render }: RowViewActionProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={render}
        aria-label={label}
        className={buttonVariants({
          variant: 'ghost',
          size: 'icon',
          className: ICON_BUTTON,
        })}
      >
        <EyeIcon aria-hidden />
      </TooltipTrigger>
      <TooltipContent>{m.row_actions_view()}</TooltipContent>
    </Tooltip>
  );
}

/** The ⋯ menu, always last; render it only when the row has an action for it. */
export function RowActionsMenu({
  label,
  children,
  open,
  onOpenChange,
  className,
}: RowActionsMenuProps) {
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className={ICON_BUTTON}
            aria-label={label}
          />
        }
      >
        <MoreHorizontal aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={cn('w-auto', className)}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
