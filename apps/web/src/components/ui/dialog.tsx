'use client';

import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { m } from '@church/i18n/messages';
import { XIcon } from 'lucide-react';
import type * as React from 'react';
import { Button } from '@/components/ui/button';
import type {
  DialogContentProps,
  DialogFooterProps,
} from '@/components/ui/dialog.types';
import { cn } from '@/lib/utils';

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

// `forceRender`: base-ui drops the backdrop of a window opened from another.
function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      forceRender
      data-slot="dialog-overlay"
      className={cn(
        'data-open:fade-in-0 data-closed:fade-out-0 fixed inset-0 isolate z-50 bg-black/10 duration-100 data-closed:animate-out data-open:animate-in supports-backdrop-filter:backdrop-blur-xs',
        className,
      )}
      {...props}
    />
  );
}

const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]';

/**
 * Wraps Tab from the last control to the first (and Shift+Tab back) at once.
 * base-ui's focus guards redirect on the next animation frame, so a fast
 * second Tab left the open dialog for the page behind it.
 */
function wrapTab(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.key !== 'Tab' || event.defaultPrevented) return;
  const tabbable = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(TABBABLE),
  ].filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.hasAttribute('data-base-ui-focus-guard') &&
      (element.checkVisibility?.() ?? true),
  );
  const first = tabbable[0];
  const last = tabbable.at(-1);
  const active = document.activeElement;
  const wrapTo = event.shiftKey
    ? active === first && last
    : active === last && first;
  if (!wrapTo) return;
  event.preventDefault();
  wrapTo.focus();
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  closeDisabled = false,
  closeLabel = m.shell_close(),
  onKeyDown,
  ...props
}: DialogContentProps) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(
          'radius-floating data-open:fade-in-0 data-open:zoom-in-95 data-closed:fade-out-0 data-closed:zoom-out-95 fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto bg-popover p-4 text-popover-foreground text-xs/relaxed shadow-xl outline-none ring-1 ring-foreground/10 duration-100 data-closed:animate-out data-open:animate-in sm:max-w-sm has-data-[slot=dialog-body]:flex has-data-[slot=dialog-body]:flex-col',
          // Keeps a title clear of the 44px close button on a phone.
          showCloseButton && 'max-md:*:data-[slot=dialog-header]:pr-10',
          className,
        )}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          wrapTab(event);
        }}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            disabled={closeDisabled}
            render={
              <Button
                variant="ghost"
                className="absolute top-2 right-2 max-md:size-11"
                size="icon"
              />
            }
          >
            <XIcon />
            <span className="sr-only">{closeLabel}</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-header"
      className={cn('flex shrink-0 flex-col gap-1 text-left', className)}
      {...props}
    />
  );
}

/**
 * The part between header and footer that scrolls on its own, so a long body
 * keeps the title, close button and actions on screen. A dialog that has one
 * lays out as a column; one without keeps the grid and scrolls as a whole.
 * Not a tab stop: its controls scroll it into view.
 * Its 8px padding, cancelled by the margin, keeps a focus ring or a widened
 * hit area at its edge from being clipped or scrolling it.
 */
function DialogBody({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-body"
      className={cn('-mx-4 -my-2 min-h-0 overflow-y-auto px-4 py-2', className)}
      {...props}
    />
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: DialogFooterProps) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        'flex shrink-0 flex-col gap-2 sm:flex-row sm:justify-end',
        className,
      )}
      {...props}
    >
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          {m.shell_close()}
        </DialogPrimitive.Close>
      )}
      {children}
    </div>
  );
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn('font-semibold text-base leading-tight', className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        'text-muted-foreground text-xs/relaxed *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground',
        className,
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
