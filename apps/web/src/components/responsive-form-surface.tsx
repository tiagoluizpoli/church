import { m } from '@church/i18n/messages';
import { X } from 'lucide-react';
import { type ReactNode, useRef } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer';
import { FormControlSizeProvider } from '@/components/ui/form-control-size';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useReturnFocus } from '@/hooks/use-return-focus';
import { cn } from '@/lib/utils';

export interface ResponsiveFormSurfaceProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: string;
  /** Save/Cancel-style buttons. Rendered by the surface itself, outside the
   * mobile scroll region, so the primary action stays in thumb reach. */
  footer?: ReactNode;
  /** Optional bounded review layout with a fixed summary and actions. */
  reviewSummary?: ReactNode;
  reviewBodyLabel?: string;
  /** With `reviewSummary`, a near-full-width review. Without it, a wide
   * form dialog whose body scrolls between a fixed header and footer. */
  wide?: boolean;
  /** A 42rem form dialog, for one group that wraps (such as Roles chips), so
   * it stays landscape on a desktop. Ignored with `wide` or `reviewSummary`. */
  medium?: boolean;
  /** Choosing in it reveals more below: the top stays put, so what was tapped
   * doesn't move. Ignored with `wide` or `reviewSummary`. */
  grows?: boolean;
  /** With `wide`, a preview dialog as large as the screen allows, at a fixed
   * height, so it never resizes while its content reloads. */
  fill?: boolean;
  closeDisabled?: boolean;
  /** The close (×) button's name; defaults to the shell's "Close". */
  closeLabel?: string;
  'data-testid'?: string;
  children: ReactNode;
}

/** Desktop-`Dialog`/mobile-`Drawer` shell swap, per shadcn's own
 * `drawer-dialog` example (research.md R1) — `md:` breakpoint mirrors the
 * project's existing convention. Owns footer placement and mobile control
 * sizing so consumers don't each have to re-adapt for the `Drawer` branch. */
export function ResponsiveFormSurface({
  open,
  onOpenChange,
  title,
  description,
  footer,
  reviewSummary,
  reviewBodyLabel,
  wide = false,
  medium = false,
  grows = false,
  fill = false,
  closeDisabled = false,
  closeLabel,
  'data-testid': dataTestId,
  children,
}: ResponsiveFormSurfaceProps) {
  const isDesktop = useMediaQuery('(min-width: 768px)');
  // A review opens on its title, not with a focus ring on its first control.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const wideForm = wide && !reviewSummary;
  const returnFocus = useReturnFocus({ open });
  // `closeDisabled` holds for every way out (Escape, overlay, swipe), not just ×.
  const requestOpenChange = (next: boolean) => {
    if (closeDisabled && !next) return;
    onOpenChange(next);
  };

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={requestOpenChange}>
        <DialogContent
          {...returnFocus}
          initialFocus={reviewSummary ? titleRef : undefined}
          closeDisabled={closeDisabled}
          closeLabel={closeLabel}
          data-testid={dataTestId}
          className={
            reviewSummary
              ? wide
                ? // Top-anchored with a lane below for toasts (bottom-right).
                  'top-6 flex h-[calc(100dvh-8rem)] max-h-[calc(100dvh-8rem)] translate-y-0 flex-col gap-0 p-0 sm:max-w-[min(96vw,1600px)]'
                : 'flex max-h-[85dvh] flex-col gap-0 p-0 sm:max-w-4xl'
              : wideForm
                ? fill
                  ? 'flex h-[calc(100dvh-4rem)] flex-col gap-0 p-0 sm:max-w-[min(96rem,calc(100%-2rem))]'
                  : 'flex max-h-[85dvh] flex-col gap-0 p-0 sm:max-w-[min(64rem,calc(100%-2rem))]'
                : cn(
                    medium && 'sm:max-w-2xl',
                    grows && 'top-[10dvh] max-h-[85dvh] translate-y-0',
                  )
          }
        >
          <DialogHeader
            className={
              reviewSummary
                ? 'shrink-0 px-6 pt-5 pr-14 pb-0'
                : wideForm
                  ? 'shrink-0 px-6 pt-5 pr-14 pb-4'
                  : undefined
            }
          >
            {/* A review shares one line between title and description. */}
            <div
              className={
                reviewSummary
                  ? 'flex flex-wrap items-baseline gap-x-3 gap-y-0.5'
                  : 'contents'
              }
            >
              <DialogTitle
                ref={titleRef}
                tabIndex={reviewSummary ? -1 : undefined}
                className={
                  reviewSummary
                    ? 'font-semibold text-base outline-none'
                    : wideForm
                      ? 'font-semibold text-base'
                      : undefined
                }
              >
                {title}
              </DialogTitle>
              {description ? (
                <DialogDescription
                  className={reviewSummary ? 'text-sm' : undefined}
                >
                  {description}
                </DialogDescription>
              ) : null}
            </div>
            {reviewSummary}
          </DialogHeader>
          {reviewSummary ? (
            <section
              aria-label={reviewBodyLabel}
              className="min-h-0 flex-1 border-y"
            >
              <ScrollArea
                className="h-full"
                viewportTestId="proposal-scroll-body"
                observeContent
                // Not a tab stop of its own: its controls scroll it into view.
                viewportTabIndex={-1}
                // `relative`: absolute children (sr-only labels) stay inside the
                // scroller instead of stretching the dialog into a second scroll.
                viewportClassName="relative px-6 pb-4"
              >
                {children}
              </ScrollArea>
            </section>
          ) : wideForm ? (
            <ScrollArea
              observeContent
              // Under a max-height-only dialog the viewport's `h-full` never resolves, so it
              // grows past this box over the footer; a nested flex column bounds it instead.
              className="flex min-h-0 flex-1 flex-col border-y"
              viewportClassName="relative min-h-0 flex-1 px-6 py-4"
            >
              {children}
            </ScrollArea>
          ) : (
            children
          )}
          {footer ? (
            <DialogFooter
              className={
                reviewSummary || wideForm ? 'shrink-0 px-6 py-4' : undefined
              }
            >
              {footer}
            </DialogFooter>
          ) : null}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={requestOpenChange} showSwipeHandle>
      <DrawerContent
        {...returnFocus}
        data-testid={dataTestId}
        className={
          reviewSummary
            ? // Stops below the toast band (top: 80px), so toasts never cover it.
              'data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-9.5rem)]'
            : grows
              ? // A bottom sheet grows upwards: hold it at its tallest instead.
                'data-[swipe-axis=y]:[--drawer-content-height:calc(100dvh-6rem)]'
              : undefined
        }
      >
        <DrawerClose
          disabled={closeDisabled}
          aria-label={closeLabel ?? m.shell_close()}
          className="radius-icon absolute top-2 right-2 flex h-11 w-11 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <X className="h-5 w-5" />
        </DrawerClose>
        <DrawerHeader
          className={
            reviewSummary
              ? 'pb-0 text-left group-data-[swipe-axis=y]/drawer-popup:text-left'
              : 'text-left'
          }
        >
          {/* Clear of the ×; both sides, so a centred title stays centred. */}
          <DrawerTitle
            className={
              reviewSummary ? 'pr-12 font-semibold text-base' : 'px-12'
            }
          >
            {title}
          </DrawerTitle>
          {description ? (
            <DrawerDescription
              className={reviewSummary ? 'sr-only' : undefined}
            >
              {description}
            </DrawerDescription>
          ) : null}
          {reviewSummary}
        </DrawerHeader>
        <FormControlSizeProvider size="touch">
          {reviewSummary ? (
            <section
              data-testid="proposal-scroll-body"
              aria-label={reviewBodyLabel}
              // Not a tab stop of its own: its controls scroll it into view.
              className="min-h-0 overflow-y-auto border-t px-4 pb-4"
            >
              {children}
            </section>
          ) : (
            <div className="overflow-auto px-4 pb-4">{children}</div>
          )}
          {footer ? (
            <DrawerFooter
              className={
                reviewSummary ? 'flex-row flex-wrap py-3 pb-4' : undefined
              }
            >
              {footer}
            </DrawerFooter>
          ) : null}
        </FormControlSizeProvider>
      </DrawerContent>
    </Drawer>
  );
}
