import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { atViewportWidth } from '@/tests/setup/viewport';

function openQuestion() {
  render(
    <AlertDialog open>
      <AlertDialogContent>
        <AlertDialogTitle>Excluir horário?</AlertDialogTitle>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction>Excluir</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>,
  );
  return ['Cancelar', 'Excluir'].map((name) =>
    screen.getByRole('button', { name }),
  );
}

describe('AlertDialog buttons (DESIGN.md, Density)', () => {
  it('are 44px on a phone', () => {
    atViewportWidth(390);
    for (const button of openQuestion()) expect(button).toHaveClass('h-11');
  });

  it('are 32px on a desktop', () => {
    atViewportWidth(1440);
    for (const button of openQuestion()) expect(button).toHaveClass('h-8');
  });
});
