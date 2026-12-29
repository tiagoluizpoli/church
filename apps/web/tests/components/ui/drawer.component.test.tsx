import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';

describe('A question over a drawer', () => {
  it('leaves the drawer as it was and dims it', () => {
    render(
      <Drawer open>
        <DrawerContent data-testid="drawer">
          <DrawerTitle>Editar modelo</DrawerTitle>
          <AlertDialog open>
            <AlertDialogContent>
              <AlertDialogTitle>Sair sem salvar?</AlertDialogTitle>
            </AlertDialogContent>
          </AlertDialog>
        </DrawerContent>
      </Drawer>,
    );

    // base-ui marks the drawer for any window opened from it, not only a drawer.
    const drawer = screen.getByTestId('drawer');
    expect(drawer).toHaveAttribute('data-nested-drawer-open');
    // jsdom applies no CSS, so what would hide it is read off the classes.
    for (const element of [drawer, ...drawer.querySelectorAll('*')])
      expect(element.getAttribute('class') ?? '').not.toContain(
        'nested-drawer',
      );
    expect(
      document.querySelector('[data-slot="alert-dialog-overlay"]'),
    ).toBeInTheDocument();
  });
});
