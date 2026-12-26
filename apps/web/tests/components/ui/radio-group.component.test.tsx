import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

describe('RadioGroup and Space', () => {
  it('picks the focused radio once, calling the caller’s own key handlers', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const onGroupKeyDown = vi.fn();
    const onItemKeyDown = vi.fn();
    render(
      <RadioGroup
        aria-label="Perfil"
        onValueChange={onValueChange}
        onKeyDown={onGroupKeyDown}
      >
        <RadioGroupItem
          value="leader"
          aria-label="Líder"
          onKeyDown={onItemKeyDown}
        />
      </RadioGroup>,
    );

    await user.tab();
    expect(screen.getByRole('radio', { name: 'Líder' })).toHaveFocus();
    await user.keyboard(' ');

    expect(screen.getByRole('radio', { name: 'Líder' })).toBeChecked();
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onGroupKeyDown).toHaveBeenCalledTimes(1);
    expect(onItemKeyDown).toHaveBeenCalledTimes(1);
  });

  it('leaves a focused disabled radio unpicked and the page where it is', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const onPageKeyDown = vi.fn(
      (event: KeyboardEvent) => event.defaultPrevented,
    );
    render(
      <RadioGroup aria-label="Perfil" onValueChange={onValueChange}>
        <RadioGroupItem value="admin" aria-label="Administrador" disabled />
        <RadioGroupItem value="leader" aria-label="Líder" />
      </RadioGroup>,
    );

    const disabled = screen.getByRole('radio', { name: 'Administrador' });
    disabled.focus();
    expect(disabled).toHaveFocus();
    window.addEventListener('keydown', onPageKeyDown, { once: true });
    await user.keyboard(' ');

    expect(disabled).not.toBeChecked();
    expect(onValueChange).not.toHaveBeenCalled();
    // A prevented Space doesn't scroll the page.
    expect(onPageKeyDown).toHaveReturnedWith(true);
  });
});
