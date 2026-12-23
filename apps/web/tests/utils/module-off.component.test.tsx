import { m } from '@church/i18n/messages';
import {
  QueryClientProvider,
  useMutation,
  useQuery,
} from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { Toaster, toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exportFilesQueryOptions } from '@/features/scheduling/hooks/use-schedule-export-files';
import { CallerCapabilitiesScopeProvider } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import { mswServer } from '@/tests/setup/msw';
import { queryClient } from '@/utils/api';
import { apiClient } from '@/utils/api-client';

const API = 'http://localhost:3000/api/v1';
const SENTENCE = 'Este módulo está desligado nesta igreja (do servidor).';
const SAVE_FAILED = 'Não foi possível salvar.';

let access: 'on' | 'off' | 'failing';
let accessReads: number;

beforeEach(() => {
  access = 'on';
  accessReads = 0;
  mswServer.use(
    http.get(`${API}/caller-capabilities`, () => {
      accessReads += 1;
      return access === 'failing'
        ? HttpResponse.json({ error: 'BOOM', message: 'x' }, { status: 500 })
        : HttpResponse.json(
            callerCapabilitiesFixture({ schedulingOff: access === 'off' }),
          );
    }),
    http.all(`${API}/*`, () =>
      HttpResponse.json(
        { error: 'MODULE_OFF', message: SENTENCE },
        { status: 403 },
      ),
    ),
  );
});

afterEach(() => {
  queryClient.clear();
});

interface CorePageProps {
  reads?: string[];
}

function Read({ path }: { path: string }) {
  useQuery({
    queryKey: [path],
    queryFn: () => apiClient({ url: `/api/v1/${path}`, method: 'GET' }),
  });
  return null;
}

/** A Core page: it stays when the Module goes off, with the reads and the save it makes to Scheduling. */
function CorePage({ reads = [] }: CorePageProps) {
  const { isResolving, modulesOn } = useCallerCapabilities();
  const save = useMutation({
    mutationFn: () => apiClient({ url: '/api/v1/save', method: 'PATCH' }),
    onError: () => toast.error(SAVE_FAILED),
  });
  if (isResolving) return null;
  return (
    <>
      <p>Módulos ligados: {modulesOn?.length}</p>
      {reads.map((path) => (
        <Read key={path} path={path} />
      ))}
      <button type="button" onClick={() => save.mutate()}>
        Salvar
      </button>
    </>
  );
}

function renderCorePage(props: CorePageProps = {}) {
  render(
    <QueryClientProvider client={queryClient}>
      <CallerCapabilitiesScopeProvider churchId="church-1" userId="u1">
        <CorePage {...props} />
      </CallerCapabilitiesScopeProvider>
      <Toaster />
    </QueryClientProvider>,
  );
}

describe('MODULE_OFF on a Core page', () => {
  it('reads the access once for every read refused together, and shows no error', async () => {
    renderCorePage({ reads: [] });
    await screen.findByText('Módulos ligados: 1');
    access = 'off';

    await Promise.allSettled(
      ['a', 'b', 'c'].map((path) =>
        queryClient.fetchQuery({
          queryKey: [path],
          queryFn: () => apiClient({ url: `/api/v1/${path}`, method: 'GET' }),
        }),
      ),
    );

    expect(await screen.findByText('Módulos ligados: 0')).toBeVisible();
    expect(accessReads).toBe(2);
    expect(screen.queryByText(SENTENCE)).not.toBeInTheDocument();
  });

  it('does not read the access again once it is known to be off', async () => {
    access = 'off';
    renderCorePage({ reads: ['a', 'b'] });
    await screen.findByText('Módulos ligados: 0');

    await waitFor(() =>
      expect(queryClient.getQueryState(['b'])?.status).toBe('error'),
    );
    expect(accessReads).toBe(1);
    expect(screen.queryByText(SENTENCE)).not.toBeInTheDocument();
  });

  it("drops a refused save without the screen's own error", async () => {
    renderCorePage();
    await screen.findByText('Módulos ligados: 1');
    access = 'off';

    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Módulos ligados: 0')).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByText(SAVE_FAILED)).not.toBeInTheDocument();
    expect(screen.queryByText(SENTENCE)).not.toBeInTheDocument();
    expect(accessReads).toBe(2);
  });

  it.each([
    'read',
    'save',
  ])("shows the server's sentence for a refused %s when the access cannot be read, without trying again", async (kind) => {
    renderCorePage();
    await screen.findByText('Módulos ligados: 1');
    access = 'failing';

    if (kind === 'save')
      await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    else
      await queryClient
        .fetchQuery({
          queryKey: ['a'],
          queryFn: () => apiClient({ url: '/api/v1/a', method: 'GET' }),
          // Its page would show a generic error of its own.
          meta: { showsOwnError: true },
        })
        .catch(() => undefined);

    expect(await screen.findByText(SENTENCE)).toBeVisible();
    expect(accessReads).toBe(2);
    expect(screen.getByText('Módulos ligados: 1')).toBeVisible();
  });

  it('recognises the refusal of a file, whose body arrives as a Blob', async () => {
    renderCorePage();
    await screen.findByText('Módulos ligados: 1');
    access = 'off';

    await queryClient
      .fetchQuery(
        exportFilesQueryOptions({
          ministryId: 'm1',
          cycleId: 'c1',
          format: 'pdf',
          layout: 'columns',
          names: 'short',
          range: null,
          split: [],
          per: [],
          part: 1,
        }),
      )
      .catch(() => undefined);

    expect(await screen.findByText('Módulos ligados: 0')).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByText(m.export_download_failed())).toBeNull();
    expect(screen.queryByText(m.common_generic_error())).toBeNull();
  });
});

describe('MODULE_LOCKED on an open page', () => {
  const LOCKED_SENTENCE =
    'Este módulo está em modo somente leitura. Fale com a liderança da igreja. (do servidor)';

  let locked: boolean;
  let lockedReads: number;

  beforeEach(() => {
    locked = false;
    lockedReads = 0;
    mswServer.use(
      http.get(`${API}/caller-capabilities`, () => {
        lockedReads += 1;
        return HttpResponse.json(
          callerCapabilitiesFixture({
            isChurchAdmin: true,
            schedulingLocked: locked,
          }),
        );
      }),
      http.all(`${API}/*`, () =>
        HttpResponse.json(
          { error: 'MODULE_LOCKED', message: LOCKED_SENTENCE },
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

  it("shows the server's sentence once and reads the rules again once", async () => {
    renderSchedulingPage();
    await screen.findByText('Pode alterar');
    locked = true;

    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Somente leitura')).toBeVisible();
    expect(await screen.findAllByText(LOCKED_SENTENCE)).toHaveLength(1);
    expect(screen.getByText('Página da escala')).toBeVisible();
    expect(lockedReads).toBe(2);
  });

  it('shows the sentence on each save refused once the Module is known locked, and reads the rules no more', async () => {
    locked = true;
    renderSchedulingPage();
    await screen.findByText('Somente leitura');
    const save = () =>
      userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await save();
    expect(await screen.findAllByText(LOCKED_SENTENCE)).toHaveLength(1);
    toast.dismiss();
    await waitFor(() => expect(screen.queryByText(LOCKED_SENTENCE)).toBeNull());

    await save();
    expect(await screen.findAllByText(LOCKED_SENTENCE)).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(lockedReads).toBe(1);
  });
});
