import { m } from '@church/i18n/messages';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DeletedAccountName } from '@/components/deleted-account-name';

describe('DeletedAccountName', () => {
  it('reads Conta excluída in muted text, with no link', () => {
    render(<DeletedAccountName />);

    const name = screen.getByText(m.person_deleted_account());
    expect(name).toHaveClass('text-muted-foreground');
    expect(name.closest('a')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
