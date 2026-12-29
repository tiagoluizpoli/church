import { m } from '@church/i18n/messages';
import { X } from 'lucide-react';
import type * as React from 'react';
import { useRef } from 'react';
import { Drawer } from 'vaul';
import './dialog-list-fade.css';
import './mobile-drawer.css';

export interface MobileDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /** A row that stays in place under the scrolling body. */
  footer?: React.ReactNode;
  /** What takes the focus back on closing, when what opened the drawer may be gone by then. */
  finalFocus?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}

export function MobileDrawer({
  open,
  onOpenChange,
  title,
  description,
  footer,
  finalFocus,
  children,
}: MobileDrawerProps) {
  const openerRef = useRef<Element | null>(null);
  return (
    // vaul leaves the focus on the page behind unless told to move it in.
    <Drawer.Root open={open} onOpenChange={onOpenChange} autoFocus>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <Drawer.Content
          onOpenAutoFocus={() => {
            openerRef.current = document.activeElement;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = finalFocus?.current ?? openerRef.current;
            if (target instanceof HTMLElement) target.focus();
          }}
          data-testid="mobile-drawer-content"
          // Escape in a menu opened from the drawer closes that menu only.
          onEscapeKeyDown={(event) => {
            if ((event.target as Element).closest('[role="menu"]'))
              event.preventDefault();
          }}
          className="mobile-drawer-content radius-sheet-top fixed right-0 bottom-0 left-0 z-50 flex max-h-[80dvh] flex-col border-border border-t bg-card outline-hidden"
        >
          <Drawer.Title className="sr-only">{title}</Drawer.Title>
          <Drawer.Description className="sr-only">
            {description}
          </Drawer.Description>
          {/* Grab Handle */}
          <div className="radius-pill mx-auto mt-4 mb-8 h-1.5 w-12 shrink-0 bg-muted" />
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label={m.shell_close()}
            className="radius-icon absolute top-2 right-2 flex h-11 w-11 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="mobile-drawer-body min-h-0 overflow-y-auto overscroll-contain px-4 pt-1 pb-4">
            {children}
          </div>
          {footer ? (
            <div className="shrink-0 border-sidebar-border border-t px-4 py-2">
              {footer}
            </div>
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
