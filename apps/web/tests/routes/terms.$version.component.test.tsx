import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/ui/sonner', () => ({
  Toaster: () => null,
}));

describe('the public Terms of Use page', () => {
  it('shows the provisional version 1, saying so, with only its topics', async () => {
    renderRoute({ initialPath: '/terms/1' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Termos de uso' }),
    ).toBeVisible();
    expect(screen.getByText('Versão 1')).toBeVisible();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Texto provisório' }),
    ).toBeVisible();
    expect(
      screen.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual([
      'As datas de cobrança: quando a fatura sai e quando vence.',
      'Os ajustes que podem entrar na próxima fatura.',
      'O fim do período de teste, quando o módulo passa a ser cobrado.',
      'O prazo extra para pagar uma fatura atrasada e o bloqueio quando ela continua sem pagamento.',
      'Não há reembolso.',
      'Por quanto tempo os dados ficam guardados.',
    ]);
  });

  it('says a version that does not exist does not', async () => {
    renderRoute({ initialPath: '/terms/9' });

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Esta versão dos Termos de uso não existe',
      }),
    ).toBeVisible();
    expect(screen.queryByRole('listitem')).toBeNull();
  });
});
