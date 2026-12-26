import { m } from '@church/i18n/messages';
import { screen, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { HttpResponse, http } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { mswServer } from '@/tests/setup/msw';
import { renderRoute } from '@/tests/setup/render-route';

const getPublicChurchProfile = vi.fn();

vi.mock('@/utils/api-instances', async () => ({
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
  publicChurchProfileApi: {
    getPublicChurchProfile: (...args: unknown[]) =>
      getPublicChurchProfile(...args),
    listPublicChurchEvents: () =>
      Promise.resolve({ timezone: 'UTC', items: [] }),
  },
}));

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/ui/sonner', () => ({
  Toaster: () => null,
}));

const PROFILE = {
  slug: 'ib-esperanca',
  name: 'Igreja Batista Esperança',
  logoUrl: 'https://storage.test/public/churches/a/logo/x.png',
  accentColor: '#1D4ED8',
  website: null,
  programme: [],
  addresses: [],
  mainAddressArea: null,
  contactGroups: [],
  legalProfile: null,
};

function notFound(): AxiosError {
  return new AxiosError('Not Found', '404', undefined, undefined, {
    status: 404,
    statusText: 'Not Found',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: 'NOT_FOUND', message: 'Não encontramos o que você pediu.' },
  });
}

describe('/$slug', () => {
  beforeEach(() => {
    getPublicChurchProfile.mockReset();
  });

  it('shows the Church name, logo and credit signed out', async () => {
    getPublicChurchProfile.mockResolvedValue(PROFILE);

    renderRoute({ initialPath: '/ib-esperanca' });

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Igreja Batista Esperança',
      }),
    ).toBeInTheDocument();
    expect(getPublicChurchProfile).toHaveBeenCalledWith('ib-esperanca');
    expect(
      screen.getByRole('img', { name: 'Logo de Igreja Batista Esperança' }),
    ).toHaveAttribute('src', PROFILE.logoUrl);
    expect(screen.getByRole('contentinfo')).toHaveTextContent(
      'Desenvolvido com Church',
    );
  });

  it('links the Church website under its name', async () => {
    getPublicChurchProfile.mockResolvedValue({
      ...PROFILE,
      website: 'https://esperanca.test/culto',
    });

    renderRoute({ initialPath: '/ib-esperanca' });

    expect(
      await screen.findByRole('link', { name: 'esperanca.test/culto' }),
    ).toHaveAttribute('href', 'https://esperanca.test/culto');
  });

  it('shows no website link when the Church has none', async () => {
    getPublicChurchProfile.mockResolvedValue(PROFILE);

    renderRoute({ initialPath: '/ib-esperanca' });

    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('link', { name: /esperanca\.test/ })).toBeNull();
  });

  it('orders the sections contacts, legal, addresses, programme, events, and names the Main Address area', async () => {
    getPublicChurchProfile.mockResolvedValue({
      ...PROFILE,
      mainAddressArea: { bairro: 'Centro', city: 'Campinas', uf: 'SP' },
      contactGroups: [
        {
          name: null,
          contacts: [
            {
              kind: 'email',
              phoneType: null,
              value: 'contato@esperanca.test',
              description: null,
              isWhatsApp: false,
            },
          ],
          socialLinks: [],
        },
      ],
      legalProfile: { legalName: 'Igreja Ltda', cnpj: '11222333000181' },
      addresses: [
        {
          label: 'Templo',
          street: 'Rua A',
          number: '10',
          complement: null,
          bairro: 'Centro',
          city: 'Campinas',
          uf: 'SP',
          cep: null,
          latitude: null,
          longitude: null,
          placeId: null,
          isMain: true,
        },
      ],
      programme: [
        {
          recurrence: { kind: 'weekly', weekdays: [0] },
          exceptOrdinals: [],
          startTime: '09:00',
          label: 'Culto',
          place: null,
          atMainAddress: false,
        },
      ],
    });

    renderRoute({ initialPath: '/ib-esperanca' });

    expect(await screen.findByText('Centro · Campinas/SP')).toBeInTheDocument();
    const titles = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    expect(titles).toEqual([
      m.public_contacts_title(),
      m.public_legal_title(),
      m.public_addresses_title(),
      m.public_programme_title(),
    ]);
  });

  it('moves an old slug to the current URL', async () => {
    getPublicChurchProfile.mockResolvedValue(PROFILE);

    const { router } = renderRoute({ initialPath: '/esperanca-antiga' });

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/ib-esperanca'),
    );
    expect(router.history.length).toBe(1);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Igreja Batista Esperança',
      }),
    ).toBeInTheDocument();
  });

  it('shows a friendly not-found page for an unknown slug', async () => {
    getPublicChurchProfile.mockRejectedValue(notFound());

    renderRoute({ initialPath: '/nao-existe' });

    expect(
      await screen.findByRole('heading', { name: 'Igreja não encontrada' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Confira o endereço. O link pode estar errado ou desatualizado.',
      ),
    ).toBeInTheDocument();
  });

  it('shows the reconnecting state, then the page, when the server is unreachable', async () => {
    const readiness = 'http://localhost:3000/api/health';
    mswServer.use(http.get(readiness, () => HttpResponse.error()));
    getPublicChurchProfile.mockRejectedValueOnce(
      new AxiosError('Network Error', 'ERR_NETWORK'),
    );
    getPublicChurchProfile.mockResolvedValue(PROFILE);
    renderRoute({ initialPath: '/ib-esperanca' });

    expect(await screen.findByText(m.shell_reconnecting_title())).toBeVisible();

    mswServer.use(http.get(readiness, () => HttpResponse.json({ ok: true })));
    window.dispatchEvent(new Event('online'));
    expect(
      await screen.findByRole('heading', { name: PROFILE.name }),
    ).toBeVisible();
  });

  it('shows the not-found page for a slug no Church can hold, without a read', async () => {
    renderRoute({ initialPath: '/login-' });

    expect(
      await screen.findByRole('heading', { name: 'Igreja não encontrada' }),
    ).toBeInTheDocument();
    expect(getPublicChurchProfile).not.toHaveBeenCalled();
  });
});
