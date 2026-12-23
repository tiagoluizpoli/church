import { QueryClientProvider, useMutation } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { Toaster, toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CallerCapabilitiesScopeProvider } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import { mswServer } from '@/tests/setup/msw';
import { queryClient } from '@/utils/api';
import { apiClient } from '@/utils/api-client';

const API = 'http://localhost:3000/api/v1';
const SENTENCE =
  'Este módulo está em modo somente leitura. Fale com a liderança da igreja. (do servidor)';

let locked: boolean;
let accessReads: number;

beforeEach(() => {
  locked = false;
  accessReads = 0;
  mswServer.use(
    http.get(`${API}/caller-capabilities`, () => {
      accessReads += 1;
      return HttpResponse.json(
        callerCapabilitiesFixture({
          isChurchAdmin: true,
          schedulingLocked: locked,
        }),
      );
    }),
    http.all(`${API}/*`, () =>
      HttpResponse.json(
        { error: 'MODULE_LOCKED', message: SENTENCE },
        { status: 403 },
      ),
    ),
  );
});

afterEach(() => {
  queryClient.clear();
});

/** A Scheduling page: it stays when the Module is locked, and hides its save. */
function SchedulingPage() {
  const { isResolving, access } = useCallerCapabilities();
  const save = useMutation({
    mutationFn: () => apiClient({ url: '/api/v1/save', method: 'PATCH' }),
  });
  if (isResolving) return null;
  const mayChange = access.heldAnywhere({
    permission: 'scheduling:ministry-settings.change',
  });
  return (
    <>
      <p>Página da escala</p>
      <p>{mayChange ? 'Pode alterar' : 'Somente leitura'}</p>
      <button type="button" onClick={() => save.mutate()}>
        Salvar
      </button>
    </>
  );
}

function renderSchedulingPage() {
  render(
    <QueryClientProvider client={queryClient}>
      <CallerCapabilitiesScopeProvider churchId="church-1" userId="u1">
        <SchedulingPage />
      </CallerCapabilitiesScopeProvider>
      <Toaster />
    </QueryClientProvider>,
  );
}

describe('MODULE_LOCKED on an open page', () => {
  it("shows the server's sentence once and reads the rules again once", async () => {
    renderSchedulingPage();
    await screen.findByText('Pode alterar');
    locked = true;

    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Somente leitura')).toBeVisible();
    expect(await screen.findAllByText(SENTENCE)).toHaveLength(1);
    expect(screen.getByText('Página da escala')).toBeVisible();
    expect(accessReads).toBe(2);
  });

  it('shows the sentence on each save refused once the Module is known locked, and reads the rules no more', async () => {
    locked = true;
    renderSchedulingPage();
    await screen.findByText('Somente leitura');
    const save = () =>
      userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await save();
    expect(await screen.findAllByText(SENTENCE)).toHaveLength(1);
    toast.dismiss();
    await waitFor(() => expect(screen.queryByText(SENTENCE)).toBeNull());

    await save();
    expect(await screen.findAllByText(SENTENCE)).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(accessReads).toBe(1);
  });
});
