import { m } from '@church/i18n/messages';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GetChurchAddressUsageBody,
  GetChurchSettings200,
  UpdateChurchSettingsBody,
} from '@/infrastructure/api/churchAPI.schemas';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const getCallerCapabilities = vi.fn();
const getChurchSettings = vi.fn();
const updateChurchSettings = vi.fn();
const getChurchSlugAvailability = vi.fn();
const getChurchAddressUsage = vi.fn();
const toastSuccess = vi.fn();
const toastPlain = vi.fn();
const toastError = vi.fn();
const uploadChurchLogo = vi.fn();
const removeChurchLogo = vi.fn();
const restoreChurchLogo = vi.fn();

const lookupCep = vi.fn();

vi.mock('@/shared/church-settings/cep-client', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/shared/church-settings/cep-client')
  >()),
  lookupCep: (...args: unknown[]) => lookupCep(...args),
}));

// The Google widgets never run in tests: the module is faked at its boundary.
const maps = vi.hoisted(() => ({
  enabled: false,
  suggest: vi.fn(),
  pick: vi.fn(),
  onDrag: undefined as undefined | ((pin: unknown) => void),
}));

vi.mock('@/features/core/church-settings/google-maps', () => ({
  isMapsEnabled: () => maps.enabled,
  createPlaceSearch: () => ({
    suggest: (input: string) => maps.suggest(input),
    pick: (suggestion: unknown) => maps.pick(suggestion),
  }),
  mountPinMap: ({ onDrag }: { onDrag: (pin: unknown) => void }) => {
    maps.onDrag = onDrag;
    return { setPin: () => undefined, destroy: () => undefined };
  },
}));

vi.mock('@/utils/api-instances', async () => ({
  churchSettingsApi: {
    getChurchSettings: (...args: unknown[]) => getChurchSettings(...args),
    updateChurchSettings: (...args: unknown[]) => updateChurchSettings(...args),
    getChurchSlugAvailability: (...args: unknown[]) =>
      getChurchSlugAvailability(...args),
    getChurchAddressUsage: (...args: unknown[]) =>
      getChurchAddressUsage(...args),
    uploadChurchLogo: (...args: unknown[]) => uploadChurchLogo(...args),
    removeChurchLogo: (...args: unknown[]) => removeChurchLogo(...args),
    restoreChurchLogo: (...args: unknown[]) => restoreChurchLogo(...args),
  },
  callerCapabilitiesApi: {
    getCallerCapabilities: (...args: unknown[]) =>
      getCallerCapabilities(...args),
  },
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
}));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'u1' }, session: {} } }),
  },
}));

vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/ui/sonner', () => ({ Toaster: () => null }));

vi.mock('sonner', () => ({
  toast: Object.assign((...args: unknown[]) => toastPlain(...args), {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  }),
}));

const SAVED: GetChurchSettings200 = {
  name: 'Igreja Semente',
  slug: 'igreja-semente',
  website: 'https://igreja-semente.test',
  accentColor: '#0f766e',
  addresses: [],
  socialLinks: [],
  logoKey: null,
  logoUrl: null,
  contacts: [],
  contactGroups: [],
  legalProfile: null,
  publicOrigin: 'https://app.church.test',
};

const NO_LEGAL_DRAFT = { legalName: '', cnpj: '', isPublic: false };

const LOGO_KEY = `public/churches/c1/logo/${'a'.repeat(64)}.png`;
const LOGO_URL = `https://storage.test/church/${LOGO_KEY}`;
const WITH_LOGO = { ...SAVED, logoKey: LOGO_KEY, logoUrl: LOGO_URL };

interface FieldErrorFixture {
  field: string;
  code: string;
  message: string;
}

interface RefusedSaveInput {
  fieldErrors: FieldErrorFixture[];
  status?: number;
}

function refusedSave({
  fieldErrors,
  status = 422,
}: RefusedSaveInput): AxiosError {
  return new AxiosError(
    'Unprocessable',
    'ERR_BAD_REQUEST',
    undefined,
    undefined,
    {
      status,
      data: {
        error: status === 404 ? 'NOT_FOUND' : 'VALIDATION_ERROR',
        message: 'Algumas informações enviadas são inválidas.',
        fieldErrors,
      },
    } as AxiosResponse,
  );
}

function renderSettings() {
  return renderRoute({
    initialPath: '/app/church-identity',
    churchTimezone: 'UTC',
  });
}

async function nameField() {
  return screen.findByRole('textbox', {
    name: m.church_settings_name_label(),
  });
}

function saveBar() {
  return screen.queryByRole('region', { name: m.church_settings_unsaved() });
}

function infoSection() {
  return screen.getByRole('button', {
    name: new RegExp(m.church_settings_section_info()),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  getCallerCapabilities.mockResolvedValue(
    callerCapabilitiesFixture({ isChurchAdmin: true }),
  );
  getChurchSettings.mockResolvedValue(SAVED);
  getChurchSlugAvailability.mockResolvedValue({ status: 'free' });
  updateChurchSettings.mockImplementation(
    async (body: UpdateChurchSettingsBody) => ({ ...SAVED, ...body }),
  );
});

describe('Church Identity screen', () => {
  it('renders at /app/church-identity under the Church Identity title', async () => {
    renderSettings();

    expect(
      await screen.findByRole('heading', { name: m.church_identity_title() }),
    ).toBeVisible();
    expect(m.church_identity_title({}, { locale: 'pt-BR' })).toBe(
      'Identidade da igreja',
    );
    expect(m.church_identity_title({}, { locale: 'en' })).toBe(
      'Church identity',
    );
  });

  it('no longer resolves the old /app/church-settings address', async () => {
    renderRoute({ initialPath: '/app/church-settings', churchTimezone: 'UTC' });

    expect(
      await screen.findByRole('heading', { name: m.shell_not_found_title() }),
    ).toBeVisible();
    expect(getChurchSettings).not.toHaveBeenCalled();
  });

  it("names the church's identity when it can't be loaded", async () => {
    getChurchSettings.mockRejectedValue(
      new AxiosError('Forbidden', 'ERR_BAD_REQUEST', undefined, undefined, {
        status: 403,
        data: {},
      } as AxiosResponse),
    );

    renderSettings();

    expect(
      await screen.findByText(m.church_identity_load_failed()),
    ).toBeVisible();
    expect(m.church_identity_load_failed({}, { locale: 'pt-BR' })).toBe(
      'Não foi possível carregar a identidade da igreja.',
    );
    expect(m.church_identity_load_failed({}, { locale: 'en' })).toBe(
      "Couldn't load the church identity.",
    );
  });

  it('offers a retry, not "no access", when what the caller may do cannot be read', async () => {
    const user = userEvent.setup();
    getCallerCapabilities.mockRejectedValueOnce(new Error('down'));
    renderSettings();

    expect(await screen.findByText(m.shell_capabilities_error())).toBeVisible();
    expect(screen.queryByText(m.shell_no_access())).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: m.common_retry() }));
    expect(await nameField()).toBeVisible();
  });

  it('refuses a Member who is not a ChurchAdmin without reading the settings', async () => {
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ ledMinistries: 1 }),
    );

    renderSettings();

    expect(await screen.findByText(m.shell_no_access())).toBeInTheDocument();
    expect(getChurchSettings).not.toHaveBeenCalled();
  });

  it('shows the saved settings, public vs admin-only counts, the Address slot and the Programme pointer', async () => {
    renderSettings();

    expect(await nameField()).toHaveValue('Igreja Semente');
    expect(
      screen.getByRole('textbox', { name: m.church_settings_website_label() }),
    ).toHaveValue('https://igreja-semente.test');
    expect(
      screen.getByTestId('church-settings-public-count'),
    ).toHaveTextContent('3');
    expect(
      screen.getByTestId('church-settings-admin-only-count'),
    ).toHaveTextContent('0');
    expect(
      screen.getByText('https://app.church.test/igreja-semente'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: new RegExp(m.church_settings_section_address()),
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: m.nav_event_templates() }),
    ).toHaveAttribute('href', '/app/event-templates');
    expect(saveBar()).not.toBeInTheDocument();
  });

  it('makes "Ver página pública" 44px high on a phone only', async () => {
    renderSettings();
    await nameField();

    // The test `matchMedia` answers yes to the phone query.
    expect(
      screen.getByRole('link', { name: m.church_settings_view_public_page() }),
    ).toHaveClass('h-11');
  });

  it('counts an emptied website out of the public items', async () => {
    const user = userEvent.setup();
    renderSettings();

    await user.clear(
      await screen.findByRole('textbox', {
        name: m.church_settings_website_label(),
      }),
    );

    expect(
      screen.getByTestId('church-settings-public-count'),
    ).toHaveTextContent('2');
  });

  it('shows the save bar only once something changed and saves the whole set with the button', async () => {
    const user = userEvent.setup();
    renderSettings();

    await user.type(await nameField(), ' Viva');
    expect(saveBar()).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );

    await waitFor(() =>
      expect(updateChurchSettings).toHaveBeenCalledWith({
        name: 'Igreja Semente Viva',
        website: 'https://igreja-semente.test',
        accentColor: '#0f766e',
        addresses: [],
        socialLinks: [],
        contacts: [],
        contactGroups: [],
        legalProfile: NO_LEGAL_DRAFT,
      }),
    );
    expect(toastSuccess).toHaveBeenCalledWith(m.church_settings_saved());
    await waitFor(() => expect(saveBar()).not.toBeInTheDocument());
  });

  it('sends a save made after the session ended to sign in, not "could not save"', async () => {
    const user = userEvent.setup();
    const onSessionExpired = vi.fn();
    updateChurchSettings.mockRejectedValue(
      new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', undefined, undefined, {
        status: 401,
        data: { error: 'UNAUTHORIZED' },
      } as AxiosResponse),
    );
    renderRoute({
      initialPath: '/app/church-identity',
      churchTimezone: 'UTC',
      onSessionExpired,
    });

    await user.type(await nameField(), ' Viva');
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );

    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
    expect(toastError).not.toHaveBeenCalled();
  });

  it('keeps unsaved edits when the settings are read again in the background', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderSettings();
    await user.type(await nameField(), ' Viva');
    getChurchSettings.mockResolvedValue({
      ...SAVED,
      website: 'https://outra-admin.test',
    });

    await act(() => queryClient.invalidateQueries());

    expect(await nameField()).toHaveValue('Igreja Semente Viva');
    expect(saveBar()).toBeInTheDocument();
  });

  it('never sends back the old link after another admin changed it while edits were unsaved', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderSettings();
    await user.type(await nameField(), ' Viva');
    getChurchSettings.mockResolvedValue({ ...SAVED, slug: 'semente-nova' });
    await act(() => queryClient.invalidateQueries());

    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );

    await waitFor(() => expect(updateChurchSettings).toHaveBeenCalled());
    expect(updateChurchSettings.mock.calls[0]?.[0]).not.toHaveProperty('slug');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('takes a background read of the settings while nothing is unsaved', async () => {
    const { queryClient } = renderSettings();
    await nameField();
    getChurchSettings.mockResolvedValue({
      ...SAVED,
      website: 'https://outra-admin.test',
    });

    await act(() => queryClient.invalidateQueries());

    await waitFor(() =>
      expect(
        screen.getByRole('textbox', {
          name: m.church_settings_website_label(),
        }),
      ).toHaveValue('https://outra-admin.test'),
    );
    expect(saveBar()).not.toBeInTheDocument();
  });

  it('saves on Ctrl+S, and picking "Padrão do app" clears the accent colour', async () => {
    const user = userEvent.setup();
    renderSettings();
    await nameField();

    await user.click(
      screen.getByRole('button', { name: m.church_settings_accent_default() }),
    );
    await user.keyboard('{Control>}s{/Control}');

    await waitFor(() =>
      expect(updateChurchSettings).toHaveBeenCalledWith({
        name: 'Igreja Semente',
        website: 'https://igreja-semente.test',
        accentColor: null,
        addresses: [],
        socialLinks: [],
        contacts: [],
        contactGroups: [],
        legalProfile: NO_LEGAL_DRAFT,
      }),
    );
  });

  it('ignores Ctrl+S while nothing changed', async () => {
    const user = userEvent.setup();
    renderSettings();
    await nameField();

    await user.keyboard('{Control>}s{/Control}');

    expect(updateChurchSettings).not.toHaveBeenCalled();
  });

  it.each([
    422, 404,
  ])('marks, counts and reopens every refused field after a save refused with %i, and clears each error on edit', async (status) => {
    updateChurchSettings.mockRejectedValue(
      refusedSave({
        status,
        fieldErrors: [
          {
            field: 'name',
            code: 'CHURCH_NAME_LENGTH',
            message: 'O nome deve ter entre 2 e 80 caracteres.',
          },
          {
            field: 'website',
            code: 'CHURCH_WEBSITE_HTTPS_ONLY',
            message: 'Use um endereço que comece com https://.',
          },
        ],
      }),
    );
    const user = userEvent.setup();
    renderSettings();
    const name = await nameField();
    await user.clear(name);
    await user.type(name, 'X');
    await user.click(infoSection());
    expect(name).not.toBeInTheDocument();

    await user.keyboard('{Control>}s{/Control}');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.church_settings_failed_many({ count: 2 }),
    );
    const reopened = await nameField();
    expect(reopened).toHaveAttribute('aria-invalid', 'true');
    expect(reopened).toHaveAccessibleDescription(
      'O nome deve ter entre 2 e 80 caracteres.',
    );
    const website = screen.getByRole('textbox', {
      name: m.church_settings_website_label(),
    });
    expect(website).toHaveAttribute('aria-invalid', 'true');
    expect(
      within(saveBar() as HTMLElement).getByText(
        m.church_settings_error_count_many({ count: 2 }),
      ),
    ).toBeInTheDocument();
    expect(infoSection()).toHaveTextContent(
      m.church_settings_section_errors_many({ count: 2 }),
    );

    await user.type(reopened, 'Y');

    expect(reopened).not.toHaveAttribute('aria-invalid');
    expect(website).toHaveAttribute('aria-invalid', 'true');
    expect(infoSection()).toHaveTextContent(
      m.church_settings_section_errors_one(),
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      m.church_settings_failed_one(),
    );
  });

  it('collapses and expands every section, showing a summary when collapsed', async () => {
    const user = userEvent.setup();
    renderSettings();
    await nameField();

    await user.click(
      screen.getByRole('button', { name: m.church_settings_collapse_all() }),
    );

    expect(
      screen.queryByRole('textbox', { name: m.church_settings_name_label() }),
    ).not.toBeInTheDocument();
    expect(infoSection()).toHaveAttribute('aria-expanded', 'false');
    expect(infoSection()).toHaveTextContent(
      'Igreja Semente · https://app.church.test/igreja-semente',
    );

    await user.click(
      screen.getByRole('button', { name: m.church_settings_expand_all() }),
    );

    expect(await nameField()).toBeInTheDocument();
  });

  it('opens the saved public page in a new tab from "Ver página pública"', async () => {
    const user = userEvent.setup();
    renderSettings();
    await user.type(await nameField(), ' Nova');

    const link = screen.getByRole('link', { name: 'Ver página pública' });
    expect(link).toHaveAttribute(
      'href',
      'https://app.church.test/igreja-semente',
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('opens the preview in a drawer from "Ver prévia"', async () => {
    const user = userEvent.setup();
    renderSettings();
    await nameField();

    await user.click(
      screen.getByRole('button', { name: m.church_settings_show_preview() }),
    );

    const drawer = await screen.findByRole('dialog', {
      name: m.church_settings_preview_title(),
    });
    expect(within(drawer).getByText('Igreja Semente')).toBeInTheDocument();
    expect(within(drawer).getByText('igreja-semente.test')).toBeInTheDocument();
  });

  describe('logo', () => {
    function logoFile(type = 'image/png', size = 1024): File {
      return new File([new Uint8Array(size)], 'logo.png', { type });
    }

    function fileInput() {
      return screen.getByLabelText(m.church_settings_logo_file());
    }

    beforeEach(() => {
      URL.createObjectURL = vi.fn(() => 'blob:logo');
      URL.revokeObjectURL = vi.fn();
      // jsdom has no canvas: the crop dialog draws through these.
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        drawImage: vi.fn(),
        fillRect: vi.fn(),
        getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) }),
      } as never);
      vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
        'data:image/png;base64,',
      );
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
        (callback: BlobCallback) =>
          callback(new Blob(['png'], { type: 'image/png' })),
      );
    });

    afterEach(() => vi.restoreAllMocks());

    /** The pick opens the crop dialog; the framed PNG is sent. */
    async function sendFramed(user: ReturnType<typeof userEvent.setup>) {
      const image = await screen.findByTestId('logo-crop-image');
      Object.defineProperty(image, 'naturalWidth', { value: 400 });
      Object.defineProperty(image, 'naturalHeight', { value: 300 });
      fireEvent.load(image);
      await user.click(
        screen.getByRole('button', {
          name: m.church_settings_logo_crop_confirm(),
        }),
      );
    }

    function refusedLogo(status: number, error: string, message: string) {
      return new AxiosError(
        'Refused',
        'ERR_BAD_REQUEST',
        undefined,
        undefined,
        { status, data: { error, message } } as AxiosResponse,
      );
    }

    it('uploads at once, keeps unsaved edits and previews the logo in light, dark and the email band', async () => {
      const user = userEvent.setup();
      uploadChurchLogo.mockResolvedValue({ ...WITH_LOGO, name: 'Ignorado' });
      renderSettings();
      await user.type(await nameField(), ' Viva');
      await user.upload(fileInput(), logoFile());
      await sendFramed(user);

      await waitFor(() =>
        expect(uploadChurchLogo).toHaveBeenCalledWith({
          file: expect.objectContaining({
            name: 'logo.png',
            type: 'image/png',
          }),
        }),
      );
      expect(toastSuccess).toHaveBeenCalledWith(
        m.church_settings_logo_updated(),
      );
      expect(await nameField()).toHaveValue('Igreja Semente Viva');
      expect(saveBar()).toBeInTheDocument();
      // The app's own tile, near-white in both themes, as the header shows it.
      for (const testId of [
        'church-preview-logo-light',
        'church-preview-logo-dark',
      ]) {
        const frame = screen.getByTestId(testId);
        const logo = within(frame).getByRole('img', {
          name: 'Igreja Semente Viva',
        });
        expect(logo).toHaveAttribute('src', LOGO_URL);
        expect(
          within(frame).getByTestId('church-logo-tile').className,
        ).not.toMatch(/bg-white|border/);
      }
      const bandLogo = within(
        screen.getByTestId('church-preview-email-band'),
      ).getByRole('img', { name: m.church_settings_logo_alt() });
      expect(bandLogo).toHaveAttribute('src', LOGO_URL);
      expect(bandLogo).toHaveStyle({ borderRadius: '8px' });
      // Centred, logo above the name, on the accent tint with its top rule.
      const band = screen.getByTestId('church-preview-email-band');
      expect(band).toHaveClass('flex-col', 'items-center', 'text-center');
      expect(band.firstElementChild).toBe(bandLogo);
      expect(band).toHaveStyle({ color: '#18181b' });
      expect(band.style.borderTop).toMatch(/^6px solid/);
      expect(
        screen.getByRole('button', { name: m.church_settings_logo_replace() }),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('church-settings-public-count'),
      ).toHaveTextContent('4');
    });

    it('shows the name alone in the email band of a Church without a logo', async () => {
      renderSettings();
      await nameField();

      const band = screen.getByTestId('church-preview-email-band');
      expect(within(band).queryByText('I')).not.toBeInTheDocument();
      expect(within(band).getByText('Igreja Semente')).toBeInTheDocument();
    });

    it('marks the Active Church options stale after an upload so the header shows the new logo', async () => {
      const user = userEvent.setup();
      uploadChurchLogo.mockResolvedValue(WITH_LOGO);
      const { queryClient } = renderSettings();
      await nameField();
      queryClient.setQueryData(['active-church', 'options'], { churches: [] });

      await user.upload(fileInput(), logoFile());
      await sendFramed(user);

      await waitFor(() =>
        expect(
          queryClient.getQueryState(['active-church', 'options'])
            ?.isInvalidated,
        ).toBe(true),
      );
    });

    it.each([
      [
        413,
        'LOGO_TOO_LARGE',
        'A imagem passa de 5 MB. Envie um arquivo menor.',
      ],
      [
        422,
        'LOGO_TOO_SMALL',
        'A imagem é pequena demais: o lado maior precisa ter pelo menos 128 px.',
      ],
      [
        422,
        'LOGO_BAD_ASPECT_RATIO',
        'A imagem precisa ser quadrada ou um pouco mais larga que alta: a proporção vai de 1:1 a 4:3.',
      ],
      [
        415,
        'LOGO_UNSUPPORTED_TYPE',
        'Formato não aceito. Envie uma imagem PNG, JPEG ou WebP.',
      ],
    ])('shows the server refusal %i %s in its own words', async (status, error, message) => {
      const user = userEvent.setup();
      uploadChurchLogo.mockRejectedValue(refusedLogo(status, error, message));
      renderSettings();
      await nameField();

      await user.upload(fileInput(), logoFile());
      await sendFramed(user);

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
    });

    it('frames the picked image first and uploads nothing when the framing is cancelled', async () => {
      const user = userEvent.setup();
      renderSettings();
      await nameField();

      await user.upload(fileInput(), logoFile());
      const dialog = await screen.findByRole('dialog', {
        name: m.church_settings_logo_crop_title(),
      });
      await user.click(
        within(dialog).getByRole('button', {
          name: m.church_settings_logo_crop_cancel(),
        }),
      );

      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', {
            name: m.church_settings_logo_crop_title(),
          }),
        ).not.toBeInTheDocument(),
      );
      expect(uploadChurchLogo).not.toHaveBeenCalled();
    });

    it('refuses a file over 5 MB or of another type without uploading it', async () => {
      const user = userEvent.setup({ applyAccept: false });
      renderSettings();
      await nameField();

      await user.upload(
        fileInput(),
        logoFile('image/png', 5 * 1024 * 1024 + 1),
      );
      expect(screen.getByRole('alert')).toHaveTextContent(
        m.error_logo_too_large(),
      );

      await user.upload(fileInput(), logoFile('image/svg+xml'));
      expect(screen.getByRole('alert')).toHaveTextContent(
        m.error_logo_unsupported_type(),
      );
      expect(uploadChurchLogo).not.toHaveBeenCalled();
    });

    it('removes the logo and puts the same one back with Desfazer', async () => {
      const user = userEvent.setup();
      getChurchSettings.mockResolvedValue(WITH_LOGO);
      removeChurchLogo.mockResolvedValue(SAVED);
      restoreChurchLogo.mockResolvedValue(WITH_LOGO);
      renderSettings();

      await user.click(
        await screen.findByRole('button', {
          name: new RegExp(m.church_settings_logo_remove()),
        }),
      );

      await waitFor(() =>
        expect(toastPlain).toHaveBeenCalledWith(
          m.church_settings_logo_removed(),
          expect.objectContaining({
            action: expect.objectContaining({
              label: m.church_settings_logo_undo(),
            }),
          }),
        ),
      );
      expect(
        await screen.findByRole('button', {
          name: new RegExp(m.church_settings_logo_upload()),
        }),
      ).toBeInTheDocument();

      const [, { action }] = toastPlain.mock.calls[0] as [
        string,
        { action: { onClick: () => void } },
      ];
      action.onClick();

      await waitFor(() =>
        expect(restoreChurchLogo).toHaveBeenCalledWith({ key: LOGO_KEY }),
      );
      expect(
        await screen.findByRole('button', {
          name: new RegExp(m.church_settings_logo_replace()),
        }),
      ).toBeInTheDocument();
    });
  });

  describe('Church Slug', () => {
    function slugField() {
      return screen.findByRole('textbox', {
        name: m.church_settings_slug_label(),
      });
    }

    it('shows the full address under the slug as it is typed', async () => {
      const user = userEvent.setup();
      renderSettings();
      const slug = await slugField();

      await user.clear(slug);
      await user.type(slug, 'esperanca');

      expect(
        screen.getByText('https://app.church.test/esperanca'),
      ).toBeInTheDocument();
    });

    it('generates the slug from the name and never changes it when the name is edited', async () => {
      const user = userEvent.setup();
      renderSettings();
      const name = await nameField();
      await user.clear(name);
      await user.type(name, 'Igreja Batista Esperança');
      expect(await slugField()).toHaveValue('igreja-semente');

      await user.click(
        screen.getByRole('button', { name: m.church_settings_slug_generate() }),
      );

      expect(await slugField()).toHaveValue('igreja-batista-esperanca');
    });

    it('asks for confirmation before a changed slug is saved, and saves it once confirmed', async () => {
      const user = userEvent.setup();
      renderSettings();
      const slug = await slugField();
      await user.clear(slug);
      await user.type(slug, 'esperanca');

      await user.click(
        screen.getByRole('button', { name: m.church_settings_save() }),
      );

      const dialog = await screen.findByRole('alertdialog');
      expect(dialog).toHaveTextContent('/igreja-semente');
      expect(dialog).toHaveTextContent('/esperanca');
      expect(updateChurchSettings).not.toHaveBeenCalled();
      await user.click(
        within(dialog).getByRole('button', {
          name: m.church_settings_slug_confirm_action(),
        }),
      );
      await waitFor(() =>
        expect(updateChurchSettings).toHaveBeenCalledWith({
          name: 'Igreja Semente',
          website: 'https://igreja-semente.test',
          accentColor: '#0f766e',
          addresses: [],
          socialLinks: [],
          contacts: [],
          contactGroups: [],
          legalProfile: NO_LEGAL_DRAFT,
          slug: 'esperanca',
        }),
      );
    });

    it('saves nothing when the confirmation is declined', async () => {
      const user = userEvent.setup();
      renderSettings();
      const slug = await slugField();
      await user.clear(slug);
      await user.type(slug, 'esperanca');
      await user.click(
        screen.getByRole('button', { name: m.church_settings_save() }),
      );

      await user.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: m.church_settings_slug_confirm_cancel(),
        }),
      );

      expect(updateChurchSettings).not.toHaveBeenCalled();
      expect(await slugField()).toHaveValue('esperanca');
    });

    it('does not ask when only the name changed', async () => {
      const user = userEvent.setup();
      renderSettings();
      await user.type(await nameField(), ' Viva');

      await user.click(
        screen.getByRole('button', { name: m.church_settings_save() }),
      );

      await waitFor(() => expect(updateChurchSettings).toHaveBeenCalled());
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it.each([
      ['Igreja Nova', m.error_church_settings_slug_format()],
      ['ab', m.error_church_settings_slug_length()],
      ['admin', m.error_church_settings_slug_reserved()],
    ])('shows a clear error for %j and does not save', async (typed, message) => {
      const user = userEvent.setup();
      renderSettings();
      const slug = await slugField();
      await user.clear(slug);
      await user.type(slug, typed);

      expect(slug).toHaveAccessibleDescription(message);
      await user.click(
        screen.getByRole('button', { name: m.church_settings_save() }),
      );
      expect(updateChurchSettings).not.toHaveBeenCalled();
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it('says a slug is taken as soon as the field is left', async () => {
      getChurchSlugAvailability.mockResolvedValue({ status: 'taken' });
      const user = userEvent.setup();
      renderSettings();
      const slug = await slugField();
      await user.clear(slug);
      await user.type(slug, 'church-b');

      await user.tab();

      await waitFor(() =>
        expect(slug).toHaveAccessibleDescription(
          m.error_church_settings_slug_taken(),
        ),
      );
      expect(getChurchSlugAvailability).toHaveBeenCalledWith({
        slug: 'church-b',
      });
    });

    it('ignores a late taken answer for a slug no longer typed', async () => {
      let answer!: (value: { status: string }) => void;
      getChurchSlugAvailability.mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const user = userEvent.setup();
      renderSettings();
      const slug = await slugField();
      await user.clear(slug);
      await user.type(slug, 'church-b');
      await user.tab();
      await user.clear(slug);
      await user.type(slug, 'church-c');

      await act(async () => answer({ status: 'taken' }));

      expect(slug).not.toHaveAccessibleDescription(
        m.error_church_settings_slug_taken(),
      );
    });

    it('leaves the slug unmarked when the availability check fails', async () => {
      getChurchSlugAvailability.mockRejectedValueOnce(new Error('offline'));
      const user = userEvent.setup();
      renderSettings();
      const slug = await slugField();
      await user.clear(slug);
      await user.type(slug, 'church-b');

      await user.tab();

      await waitFor(() => expect(getChurchSlugAvailability).toHaveBeenCalled());
      expect(slug).not.toHaveAccessibleDescription(
        m.error_church_settings_slug_taken(),
      );
    });

    it("shows the server's refusal of a slug taken meanwhile", async () => {
      updateChurchSettings.mockRejectedValue(
        refusedSave({
          fieldErrors: [
            {
              field: 'slug',
              code: 'CHURCH_SLUG_TAKEN',
              message: m.error_church_settings_slug_taken(),
            },
          ],
        }),
      );
      const user = userEvent.setup();
      renderSettings();
      const slug = await slugField();
      await user.clear(slug);
      await user.type(slug, 'church-b');
      await user.click(
        screen.getByRole('button', { name: m.church_settings_save() }),
      );
      await user.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: m.church_settings_slug_confirm_action(),
        }),
      );

      await waitFor(() =>
        expect(slug).toHaveAccessibleDescription(
          m.error_church_settings_slug_taken(),
        ),
      );
    });
  });
});

const SEDE: GetChurchSettings200['addresses'][number] = {
  id: 'a1',
  label: 'Templo',
  street: 'Rua das Flores',
  number: '120',
  complement: null,
  bairro: 'Centro',
  city: 'Campinas',
  uf: 'SP',
  cep: null,
  country: 'BR',
  isPublic: true,
  isMain: true,
  latitude: -22.9,
  longitude: -47.06,
  pinSource: 'admin',
  placeId: null,
};
const CASA = {
  ...SEDE,
  id: 'a2',
  label: 'Casa do Marcos',
  street: 'Rua das Acácias',
  isPublic: false,
  isMain: false,
  latitude: null,
  longitude: null,
  pinSource: null,
};

function withAddresses(...addresses: GetChurchSettings200['addresses']) {
  getChurchSettings.mockResolvedValue({ ...SAVED, addresses });
}

async function fillNewAddress(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    await screen.findByRole('button', {
      name: m.church_settings_address_add(),
    }),
  );
  const dialog = await screen.findByRole('dialog');
  await user.click(
    within(dialog).getByRole('button', {
      name: m.church_settings_address_search_manual(),
    }),
  );
  const field = (label: string) =>
    within(dialog).getByRole('textbox', { name: label });
  await user.type(field(m.church_settings_address_label_label()), 'Anexo');
  await user.type(field(m.church_settings_address_street()), 'Avenida Brasil');
  await user.click(
    within(dialog).getByRole('checkbox', {
      name: m.church_settings_address_no_number(),
    }),
  );
  await user.type(field(m.church_settings_address_bairro()), 'Jardim Novo');
  await user.type(field(m.church_settings_address_city()), 'Campinas');
  await user.click(
    within(dialog).getByRole('combobox', {
      name: m.church_settings_address_uf(),
    }),
  );
  await user.click(await screen.findByRole('option', { name: 'SP' }));
  return dialog;
}

describe('Church Identity header', () => {
  it('only informs: the page actions sit outside the title box', async () => {
    renderSettings();
    const title = await screen.findByRole('heading', { level: 1 });
    const box = title.closest('section') as HTMLElement;

    expect(within(box).queryByRole('button')).toBeNull();
    expect(within(box).queryByRole('link')).toBeNull();
    expect(
      screen.getByRole('link', { name: m.church_settings_view_public_page() }),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: m.church_settings_collapse_all() }),
    ).toBeVisible();
  });
});

describe('Church Identity leave guard', () => {
  it('asks before leaving with unsaved edits, stays, then discards', async () => {
    const user = userEvent.setup();
    const { router } = renderSettings();
    await user.type(await nameField(), ' Nova');

    void router.navigate({ to: '/app/people' });
    const leave = await screen.findByRole('alertdialog', {
      name: m.leave_guard_title(),
    });
    await user.click(
      within(leave).getByRole('button', { name: m.leave_guard_stay() }),
    );
    expect(router.state.location.pathname).toBe('/app/church-identity');
    expect(await nameField()).toHaveValue('Igreja Semente Nova');

    void router.navigate({ to: '/app/people' });
    await user.click(
      within(
        await screen.findByRole('alertdialog', {
          name: m.leave_guard_title(),
        }),
      ).getByRole('button', { name: m.leave_guard_confirm() }),
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/app/people'),
    );
  });

  it('leaves without asking when nothing changed', async () => {
    const { router } = renderSettings();
    await nameField();

    await router.navigate({ to: '/app/people' });

    expect(router.state.location.pathname).toBe('/app/people');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('Church Settings addresses', () => {
  async function openNewAddress(user: ReturnType<typeof userEvent.setup>) {
    await user.click(
      await screen.findByRole('button', {
        name: m.church_settings_address_add(),
      }),
    );
    return screen.findByRole('dialog');
  }

  const searchField = (dialog: HTMLElement) =>
    within(dialog).getByRole('searchbox', {
      name: m.church_settings_address_search(),
    });

  /** The one search field: a CEP is looked up as soon as its 8 digits are typed. */
  async function searchCep(
    user: ReturnType<typeof userEvent.setup>,
    dialog: HTMLElement,
    typed: string,
  ) {
    await user.type(searchField(dialog), typed);
  }

  async function enterManually(
    user: ReturnType<typeof userEvent.setup>,
    dialog: HTMLElement,
  ) {
    await user.click(
      within(dialog).getByRole('button', {
        name: m.church_settings_address_search_manual(),
      }),
    );
  }

  it('starts with only the search field and reveals empty fields for manual entry', async () => {
    const user = userEvent.setup();
    renderSettings();
    const dialog = await openNewAddress(user);

    expect(searchField(dialog)).toHaveFocus();
    expect(
      within(dialog).queryByRole('textbox', {
        name: m.church_settings_address_street(),
      }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', {
        name: m.church_settings_address_confirm_add(),
      }),
    ).toBeDisabled();

    await enterManually(user, dialog);

    const street = within(dialog).getByRole('textbox', {
      name: m.church_settings_address_street(),
    });
    expect(street).toHaveValue('');
    expect(street).toHaveFocus();
    expect(
      within(dialog).queryByRole('searchbox', {
        name: m.church_settings_address_search(),
      }),
    ).not.toBeInTheDocument();
  });

  it('opens an existing address for editing with its fields shown, not the search', async () => {
    const user = userEvent.setup();
    withAddresses(SEDE);
    renderSettings();
    await user.click(
      await screen.findByRole('button', {
        name: m.church_settings_address_edit({ name: 'Templo' }),
      }),
    );
    const dialog = await screen.findByRole('dialog');

    expect(
      within(dialog).getByRole('textbox', {
        name: m.church_settings_address_street(),
      }),
    ).toHaveValue('Rua das Flores');
    expect(
      within(dialog).getByRole('textbox', {
        name: m.church_settings_address_number(),
      }),
    ).toHaveValue('120');
    expect(
      within(dialog).queryByRole('searchbox', {
        name: m.church_settings_address_search(),
      }),
    ).not.toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', {
        name: m.church_settings_address_search_again(),
      }),
    );
    expect(searchField(dialog)).toHaveFocus();
  });

  it('fills the same fields from a CEP and saves only what is confirmed', async () => {
    lookupCep.mockResolvedValue({
      cep: '13015904',
      street: 'Rua Barão de Jaguara',
      bairro: 'Centro',
      city: 'Campinas',
      uf: 'SP',
    });
    const user = userEvent.setup();
    renderSettings();

    const dialog = await openNewAddress(user);
    await searchCep(user, dialog, '13015-904');

    expect(lookupCep).toHaveBeenCalledWith(
      expect.objectContaining({ cep: '13015904' }),
    );
    await waitFor(() =>
      expect(
        within(dialog).getByRole('textbox', {
          name: m.church_settings_address_street(),
        }),
      ).toHaveValue('Rua Barão de Jaguara'),
    );
    expect(
      within(dialog).getByRole('textbox', {
        name: m.church_settings_address_bairro(),
      }),
    ).toHaveValue('Centro');
    expect(
      within(dialog).getByRole('textbox', {
        name: m.church_settings_address_city(),
      }),
    ).toHaveValue('Campinas');
    expect(
      within(dialog).getByRole('combobox', {
        name: m.church_settings_address_uf(),
      }),
    ).toHaveTextContent('SP');
    expect(saveBar()).not.toBeInTheDocument();

    const number = within(dialog).getByRole('textbox', {
      name: m.church_settings_address_number(),
    });
    expect(number).toHaveFocus();
    await user.type(number, '100');
    await user.clear(
      within(dialog).getByRole('textbox', {
        name: m.church_settings_address_street(),
      }),
    );
    await user.type(
      within(dialog).getByRole('textbox', {
        name: m.church_settings_address_street(),
      }),
      'Rua Corrigida',
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.church_settings_address_confirm_add(),
      }),
    );
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );
    await waitFor(() =>
      expect(updateChurchSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          addresses: [
            expect.objectContaining({
              street: 'Rua Corrigida',
              number: '100',
              bairro: 'Centro',
              city: 'Campinas',
              uf: 'SP',
              cep: '13015904',
            }),
          ],
        }),
      ),
    );
  });

  const SUGGESTION = {
    placeId: 'ChIJ-place',
    main: 'Avenida Brasil, 500',
    secondary: 'Jardim Novo, Campinas - SP',
  };

  /** Text in the search field asks Google; picking a suggestion fills the fields. */
  async function pickPlace(
    user: ReturnType<typeof userEvent.setup>,
    dialog: HTMLElement,
  ) {
    maps.suggest.mockResolvedValue([SUGGESTION]);
    maps.pick.mockResolvedValue(PLACE);
    await user.type(searchField(dialog), 'Avenida Brasil');
    await user.click(
      await within(dialog).findByRole('button', {
        name: /Avenida Brasil, 500/,
      }),
    );
    await within(dialog).findByRole('textbox', {
      name: m.church_settings_address_street(),
    });
  }

  const PLACE = {
    placeId: 'ChIJ-place',
    street: 'Avenida Brasil',
    number: '500',
    bairro: 'Jardim Novo',
    city: 'Campinas',
    uf: 'SP',
    cep: '13000000',
    latitude: -22.9,
    longitude: -47.06,
  };

  async function saveNewAddress(
    user: ReturnType<typeof userEvent.setup>,
    dialog: HTMLElement,
  ) {
    await user.click(
      within(dialog).getByRole('button', {
        name: m.church_settings_address_confirm_add(),
      }),
    );
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );
    await waitFor(() => expect(updateChurchSettings).toHaveBeenCalled());
    return updateChurchSettings.mock.calls.at(-1)?.[0].addresses[0];
  }

  it('offers neither search nor map without a Google key, and still saves by CEP', async () => {
    maps.enabled = false;
    lookupCep.mockResolvedValue({
      cep: '13015904',
      street: 'Rua Barão de Jaguara',
      bairro: 'Centro',
      city: 'Campinas',
      uf: 'SP',
    });
    const user = userEvent.setup();
    renderSettings();

    const dialog = await openNewAddress(user);
    await user.type(searchField(dialog), 'Rua Barão');
    expect(
      await within(dialog).findByText(
        m.church_settings_address_search_cep_only(),
      ),
    ).toBeInTheDocument();
    expect(maps.suggest).not.toHaveBeenCalled();
    await user.clear(searchField(dialog));
    await searchCep(user, dialog, '13015904');
    expect(within(dialog).queryByRole('application')).not.toBeInTheDocument();
    await user.type(
      await within(dialog).findByRole('textbox', {
        name: m.church_settings_address_number(),
      }),
      '10',
    );
    const saved = await saveNewAddress(user, dialog);
    expect(saved).toEqual(
      expect.objectContaining({
        street: 'Rua Barão de Jaguara',
        cep: '13015904',
      }),
    );
    expect(saved.latitude ?? null).toBeNull();
  });

  describe('with a Google key', () => {
    beforeEach(() => {
      maps.enabled = true;
    });
    afterEach(() => {
      maps.enabled = false;
    });

    it('says the Google search and map did not load, and keeps CEP and manual entry', async () => {
      const user = userEvent.setup();
      renderSettings();
      const dialog = await openNewAddress(user);
      maps.suggest.mockRejectedValue(new Error('offline'));

      await user.type(searchField(dialog), 'Avenida Brasil');

      expect(
        await within(dialog).findByText(
          m.church_settings_address_maps_failed(),
        ),
      ).toBeInTheDocument();
      await enterManually(user, dialog);
      const street = within(dialog).getByRole('textbox', {
        name: m.church_settings_address_street(),
      });
      await user.type(street, 'Rua Manual');
      expect(street).toHaveValue('Rua Manual');
    });

    it('fills the fields from a picked place and proposes a pin from Google', async () => {
      const user = userEvent.setup();
      renderSettings();
      const dialog = await openNewAddress(user);

      await pickPlace(user, dialog);

      expect(maps.suggest).toHaveBeenCalledWith('Avenida Brasil');
      expect(maps.pick).toHaveBeenCalledWith(SUGGESTION);
      expect(
        within(dialog).getByRole('textbox', {
          name: m.church_settings_address_street(),
        }),
      ).toHaveValue('Avenida Brasil');
      // The number came with the place: the complement is next.
      expect(
        within(dialog).getByRole('textbox', {
          name: m.church_settings_address_complement(),
        }),
      ).toHaveFocus();
      expect(within(dialog).getByRole('application')).toBeInTheDocument();
      expect(
        within(dialog).getByText(m.church_settings_address_pin_source_google()),
      ).toBeInTheDocument();
      const saved = await saveNewAddress(user, dialog);
      expect(saved).toEqual(
        expect.objectContaining({
          street: 'Avenida Brasil',
          number: '500',
          city: 'Campinas',
          uf: 'SP',
          placeId: 'ChIJ-place',
          latitude: -22.9,
          longitude: -47.06,
          pinSource: 'google',
        }),
      );
    });

    it('stores a confirmed pin as admin data', async () => {
      const user = userEvent.setup();
      renderSettings();
      const dialog = await openNewAddress(user);
      await pickPlace(user, dialog);
      await user.click(
        await within(dialog).findByRole('button', {
          name: m.church_settings_address_pin_confirm(),
        }),
      );
      const saved = await saveNewAddress(user, dialog);
      expect(saved).toEqual(
        expect.objectContaining({ latitude: -22.9, pinSource: 'admin' }),
      );
    });

    it('stores a dragged pin as admin data', async () => {
      const user = userEvent.setup();
      renderSettings();
      const dialog = await openNewAddress(user);
      await pickPlace(user, dialog);
      act(() => maps.onDrag?.({ latitude: -22.95, longitude: -47.1 }));
      const saved = await saveNewAddress(user, dialog);
      expect(saved).toEqual(
        expect.objectContaining({
          latitude: -22.95,
          longitude: -47.1,
          pinSource: 'admin',
        }),
      );
    });

    it('saves without a pin when the admin removes it', async () => {
      const user = userEvent.setup();
      renderSettings();
      const dialog = await openNewAddress(user);
      await pickPlace(user, dialog);
      await user.click(
        await within(dialog).findByRole('button', {
          name: m.church_settings_address_pin_remove(),
        }),
      );
      const saved = await saveNewAddress(user, dialog);
      expect(saved).toEqual(
        expect.objectContaining({
          latitude: null,
          longitude: null,
          pinSource: null,
        }),
      );
    });

    it('proposes a pin with source cep from a CEP that yields coordinates', async () => {
      lookupCep.mockResolvedValue({
        cep: '13015904',
        street: 'Rua Barão de Jaguara',
        bairro: 'Centro',
        city: 'Campinas',
        uf: 'SP',
        latitude: -22.9,
        longitude: -47.06,
      });
      const user = userEvent.setup();
      renderSettings();
      const dialog = await openNewAddress(user);
      await searchCep(user, dialog, '13015904');
      await user.type(
        await within(dialog).findByRole('textbox', {
          name: m.church_settings_address_number(),
        }),
        '10',
      );
      const saved = await saveNewAddress(user, dialog);
      expect(saved).toEqual(
        expect.objectContaining({
          latitude: -22.9,
          longitude: -47.06,
          pinSource: 'cep',
        }),
      );
    });

    it('drops the place id once street, number or city change', async () => {
      const user = userEvent.setup();
      renderSettings();
      const dialog = await openNewAddress(user);
      await pickPlace(user, dialog);
      const city = await within(dialog).findByRole('textbox', {
        name: m.church_settings_address_city(),
      });
      await user.clear(city);
      await user.type(city, 'Valinhos');
      const saved = await saveNewAddress(user, dialog);
      expect(saved.placeId).toBeNull();
    });
  });

  it.each([
    '1301590',
    '1301a904',
  ])('refuses the CEP %j before any lookup', async (typed) => {
    const user = userEvent.setup();
    renderSettings();

    const dialog = await openNewAddress(user);
    await searchCep(user, dialog, `${typed}{Enter}`);

    expect(
      await within(dialog).findByText(m.church_settings_address_cep_invalid()),
    ).toBeInTheDocument();
    expect(lookupCep).not.toHaveBeenCalled();
  });

  it('says so for an unknown CEP and keeps manual entry usable', async () => {
    lookupCep.mockResolvedValue(null);
    const user = userEvent.setup();
    renderSettings();

    const dialog = await openNewAddress(user);
    await searchCep(user, dialog, '99999999');

    expect(
      await within(dialog).findByText(
        m.church_settings_address_cep_not_found(),
      ),
    ).toBeInTheDocument();
    await enterManually(user, dialog);
    const street = within(dialog).getByRole('textbox', {
      name: m.church_settings_address_street(),
    });
    await user.type(street, 'Rua Manual');
    expect(street).toHaveValue('Rua Manual');
  });

  it('says so when every provider fails and keeps manual entry usable', async () => {
    const { CepLookupFailed } = await import(
      '@/shared/church-settings/cep-client'
    );
    lookupCep.mockRejectedValue(new CepLookupFailed());
    const user = userEvent.setup();
    renderSettings();

    const dialog = await openNewAddress(user);
    await searchCep(user, dialog, '13015904');

    expect(
      await within(dialog).findByText(m.church_settings_address_cep_failed()),
    ).toBeInTheDocument();
    await enterManually(user, dialog);
    const street = within(dialog).getByRole('textbox', {
      name: m.church_settings_address_street(),
    });
    await user.type(street, 'Rua Manual');
    expect(street).toHaveValue('Rua Manual');
  });

  it('keeps what is typed while a CEP is looked up when the CEP lacks that field', async () => {
    let answer!: (value: unknown) => void;
    lookupCep.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const user = userEvent.setup();
    renderSettings();
    const dialog = await openNewAddress(user);
    await searchCep(user, dialog, '13015904');
    await enterManually(user, dialog);
    const street = within(dialog).getByRole('textbox', {
      name: m.church_settings_address_street(),
    });

    await user.type(street, 'Rua Digitada');
    await act(async () =>
      answer({
        cep: '13015904',
        street: '',
        bairro: '',
        city: 'Campinas',
        uf: 'SP',
      }),
    );

    expect(street).toHaveValue('Rua Digitada');
    expect(
      within(dialog).getByRole('textbox', {
        name: m.church_settings_address_city(),
      }),
    ).toHaveValue('Campinas');
  });

  it('says the lookup failed on any lookup error, not only a provider one', async () => {
    lookupCep.mockRejectedValue(new Error('aborted'));
    const user = userEvent.setup();
    renderSettings();

    const dialog = await openNewAddress(user);
    await searchCep(user, dialog, '13015904');

    expect(
      await within(dialog).findByText(m.church_settings_address_cep_failed()),
    ).toBeInTheDocument();
  });

  it('adds the first address by hand as the Main Address, staged into the save bar', async () => {
    const user = userEvent.setup();
    renderSettings();

    const dialog = await fillNewAddress(user);
    expect(
      within(dialog).getByText(m.church_settings_address_home_note()),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('switch', {
        name: new RegExp(m.church_settings_address_public()),
      }),
    ).toBeChecked();
    await user.click(
      within(dialog).getByRole('button', {
        name: m.church_settings_address_confirm_add(),
      }),
    );

    expect(saveBar()).toBeInTheDocument();
    expect(
      screen.getByText(m.church_settings_address_main_badge()),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Avenida Brasil, s/n · Jardim Novo · Campinas/SP'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('church-settings-public-count'),
    ).toHaveTextContent('4');
    expect(updateChurchSettings).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );
    await waitFor(() =>
      expect(updateChurchSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          addresses: [
            expect.objectContaining({
              id: null,
              label: 'Anexo',
              street: 'Avenida Brasil',
              number: 's/n',
              uf: 'SP',
              isMain: true,
              isPublic: true,
            }),
          ],
        }),
      ),
    );
  });

  it('counts private addresses as admin-only and summarises the collapsed section', async () => {
    const user = userEvent.setup();
    withAddresses(SEDE, CASA);
    renderSettings();
    await nameField();

    expect(
      screen.getByTestId('church-settings-public-count'),
    ).toHaveTextContent('4');
    expect(
      screen.getByTestId('church-settings-admin-only-count'),
    ).toHaveTextContent('1');
    await user.click(
      screen.getByRole('button', {
        name: new RegExp(m.church_settings_section_address()),
      }),
    );
    expect(
      screen.getByText(
        m.church_settings_address_summary_many({
          count: 2,
          place: 'Campinas/SP',
        }),
      ),
    ).toBeInTheDocument();
  });

  it('toggles Público, moves the Main role, reorders and edits, all staged', async () => {
    const user = userEvent.setup();
    withAddresses(SEDE, CASA);
    renderSettings();
    await nameField();

    await user.click(
      screen.getByRole('switch', {
        name: m.church_settings_address_public_toggle({
          name: 'Casa do Marcos',
        }),
      }),
    );
    await user.click(
      screen.getByRole('button', {
        name: m.church_settings_address_make_main(),
      }),
    );
    await user.click(
      screen.getByRole('button', {
        name: m.church_settings_address_move_up({ name: 'Casa do Marcos' }),
      }),
    );
    await user.click(
      screen.getByRole('button', {
        name: m.church_settings_address_edit({ name: 'Templo' }),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    // The dialog moves focus to its first control a frame after it opens; typing
    // before then sends the rest of the street to that control.
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', {
          name: m.church_settings_address_search_again(),
        }),
      ).toHaveFocus(),
    );
    const street = within(dialog).getByRole('textbox', {
      name: m.church_settings_address_street(),
    });
    await user.clear(street);
    await user.type(street, 'Rua Nova');
    await user.click(
      within(dialog).getByRole('button', {
        name: m.church_settings_address_confirm_edit(),
      }),
    );
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );

    await waitFor(() =>
      expect(updateChurchSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          addresses: [
            expect.objectContaining({ id: 'a2', isPublic: true, isMain: true }),
            expect.objectContaining({
              id: 'a1',
              street: 'Rua Nova',
              isMain: false,
              latitude: -22.9,
              pinSource: 'admin',
            }),
          ],
        }),
      ),
    );
  });

  it('blocks deleting the Main Address while others exist, and allows the last one', async () => {
    const user = userEvent.setup();
    withAddresses(SEDE, CASA);
    getChurchAddressUsage.mockResolvedValue({ templates: [], events: [] });
    renderSettings();
    await nameField();

    const blocked = screen.getByRole('button', {
      name: m.church_settings_address_delete({ name: 'Templo' }),
    });
    expect(blocked).toBeDisabled();
    // The reason is on screen and read with the button, not a hover title.
    expect(blocked).toHaveAccessibleDescription(
      m.church_settings_address_delete_main_blocked(),
    );
    expect(
      screen.getByText(m.church_settings_address_delete_main_blocked()),
    ).toBeVisible();
    await user.click(
      screen.getByRole('button', {
        name: m.church_settings_address_delete({ name: 'Casa do Marcos' }),
      }),
    );
    expect(
      await screen.findByRole('button', {
        name: m.church_settings_address_delete({ name: 'Templo' }),
      }),
    ).toBeEnabled();
  });

  it('says so, and deletes nothing, when where an address is used cannot be read', async () => {
    const user = userEvent.setup();
    withAddresses(SEDE, CASA);
    getChurchAddressUsage.mockRejectedValue(new Error('offline'));
    renderSettings();
    await nameField();

    await user.click(
      screen.getByRole('button', {
        name: m.church_settings_address_delete({ name: 'Casa do Marcos' }),
      }),
    );

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        m.church_settings_address_usage_failed(),
      ),
    );
    expect(saveBar()).not.toBeInTheDocument();
  });

  it('lists where an address in use is used and defaults the replacement to the Main Address', async () => {
    const user = userEvent.setup();
    withAddresses(SEDE, CASA);
    getChurchAddressUsage.mockResolvedValue({
      templates: [{ id: 't1', name: 'Domingo' }],
      events: [
        {
          id: 'e1',
          title: 'Culto de março',
          start: '2099-03-01T22:00:00.000Z',
        },
      ],
    });
    updateChurchSettings.mockResolvedValue({ ...SAVED, addresses: [SEDE] });
    renderSettings();
    await nameField();

    await user.click(
      screen.getByRole('button', {
        name: m.church_settings_address_delete({ name: 'Casa do Marcos' }),
      }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(getChurchAddressUsage).toHaveBeenCalledWith({ addressIds: ['a2'] });
    expect(
      within(dialog).getByText(
        m.church_settings_address_in_use_template({ name: 'Domingo' }),
      ),
    ).toBeVisible();
    expect(
      within(dialog).getByText(
        // Church time (UTC in this suite) tells same-named Events apart.
        m.church_settings_address_in_use_event({
          title: 'Culto de março',
          when: '01/03/2099 22:00',
        }),
      ),
    ).toBeVisible();
    expect(
      within(dialog).getByRole('combobox', {
        name: m.church_settings_address_replacement_label(),
      }),
    ).toHaveTextContent('Templo');

    await user.click(
      within(dialog).getByRole('button', {
        name: m.church_settings_address_in_use_confirm(),
      }),
    );
    await user.click(
      await screen.findByRole('button', { name: m.church_settings_save() }),
    );

    await waitFor(() =>
      expect(updateChurchSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          addressReplacements: [
            { addressId: 'a2', replacementAddressId: 'a1' },
          ],
        }),
      ),
    );
  });

  it('asks again for a replacement when the chosen replacement is deleted too', async () => {
    const user = userEvent.setup();
    const ANEXO = {
      ...CASA,
      id: 'a3',
      label: 'Anexo',
      street: 'Avenida Brasil',
    };
    withAddresses(SEDE, CASA, ANEXO);
    getChurchAddressUsage.mockImplementation(
      async ({ addressIds }: GetChurchAddressUsageBody) =>
        addressIds.includes('a2')
          ? { templates: [{ id: 't1', name: 'Domingo' }], events: [] }
          : { templates: [], events: [] },
    );
    renderSettings();
    await nameField();

    await user.click(
      screen.getByRole('button', {
        name: m.church_settings_address_delete({ name: 'Casa do Marcos' }),
      }),
    );
    const first = await screen.findByRole('dialog');
    await user.click(
      within(first).getByRole('combobox', {
        name: m.church_settings_address_replacement_label(),
      }),
    );
    await user.click(await screen.findByRole('option', { name: 'Anexo' }));
    await user.click(
      within(first).getByRole('button', {
        name: m.church_settings_address_in_use_confirm(),
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(
      screen.getByRole('button', {
        name: m.church_settings_address_delete({ name: 'Anexo' }),
      }),
    );
    const second = await screen.findByRole('dialog');
    expect(getChurchAddressUsage).toHaveBeenLastCalledWith({
      addressIds: ['a3', 'a2'],
    });
    expect(
      within(second).getByText(
        m.church_settings_address_in_use_template({ name: 'Domingo' }),
      ),
    ).toBeVisible();
    await user.click(
      within(second).getByRole('button', {
        name: m.church_settings_address_in_use_confirm(),
      }),
    );
    await user.click(
      await screen.findByRole('button', { name: m.church_settings_save() }),
    );

    await waitFor(() =>
      expect(updateChurchSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          addressReplacements: [
            { addressId: 'a2', replacementAddressId: 'a1' },
            { addressId: 'a3', replacementAddressId: 'a1' },
          ],
        }),
      ),
    );
  });

  it('names the deleted address whose replacement the server refused, and counts it', async () => {
    const user = userEvent.setup();
    withAddresses(SEDE, CASA);
    getChurchAddressUsage.mockResolvedValue({
      templates: [{ id: 't1', name: 'Domingo' }],
      events: [],
    });
    updateChurchSettings.mockRejectedValue(
      refusedSave({
        fieldErrors: [
          {
            field: 'addressReplacements.0.replacementAddressId',
            code: 'INVALID',
            message: 'Valor inválido.',
          },
        ],
      }),
    );
    renderSettings();
    await nameField();
    await user.click(
      screen.getByRole('button', {
        name: m.church_settings_address_delete({ name: 'Casa do Marcos' }),
      }),
    );
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: m.church_settings_address_in_use_confirm(),
      }),
    );
    await user.click(
      screen.getByRole('button', {
        name: new RegExp(m.church_settings_section_address()),
      }),
    );

    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );

    expect(
      await screen.findByText(
        m.church_settings_address_replacement_refused({
          name: 'Casa do Marcos',
        }),
      ),
    ).toBeVisible();
    expect(
      screen.getByText(m.church_settings_section_errors_one()),
    ).toBeInTheDocument();
  });

  const saveAfterToggle = async (user: ReturnType<typeof userEvent.setup>) => {
    await nameField();
    await user.click(
      screen.getByRole('switch', {
        name: m.church_settings_address_public_toggle({
          name: 'Casa do Marcos',
        }),
      }),
    );
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );
  };

  it('says a private Main Address still shows its bairro and city publicly', async () => {
    const user = userEvent.setup();
    withAddresses(SEDE, CASA);
    renderSettings();
    const toggle = await screen.findByRole('switch', {
      name: m.church_settings_address_public_toggle({ name: 'Templo' }),
    });
    expect(
      screen.queryByText(m.church_settings_address_main_private_hint()),
    ).toBeNull();

    await user.click(toggle);

    expect(
      screen.getByText(m.church_settings_address_main_private_hint()),
    ).toBeVisible();
    expect(toggle).toHaveAccessibleDescription(
      m.church_settings_address_main_private_hint(),
    );
  });

  it('says the limit next to each list the server refused as too long', async () => {
    const user = userEvent.setup();
    withAddresses(SEDE, CASA);
    updateChurchSettings.mockRejectedValue(
      refusedSave({
        fieldErrors: [
          {
            field: 'contacts',
            code: 'CONTACTS_TOO_MANY',
            message: m.error_church_settings_contacts_too_many(),
          },
          {
            field: 'addresses',
            code: 'ADDRESSES_TOO_MANY',
            message: m.error_church_settings_addresses_too_many(),
          },
          {
            field: 'socialLinks',
            code: 'SOCIAL_LINKS_TOO_MANY',
            message: m.error_church_settings_social_links_too_many(),
          },
        ],
      }),
    );
    renderSettings();
    await saveAfterToggle(user);

    for (const message of [
      m.error_church_settings_contacts_too_many(),
      m.error_church_settings_addresses_too_many(),
      m.error_church_settings_social_links_too_many(),
    ]) {
      expect(await screen.findByText(message)).toBeVisible();
    }
    expect(
      screen.getAllByText(m.church_settings_section_errors_one()),
    ).toHaveLength(3);
  });

  it('says on the row when another admin removed the address meanwhile', async () => {
    const user = userEvent.setup();
    withAddresses(SEDE, CASA);
    updateChurchSettings.mockRejectedValue(
      refusedSave({
        fieldErrors: [
          {
            field: 'addresses.1.id',
            code: 'INVALID',
            message: m.error_church_settings_invalid(),
          },
        ],
      }),
    );
    renderSettings();
    await saveAfterToggle(user);

    expect(
      await screen.findByText(m.church_settings_address_row_gone()),
    ).toBeVisible();
  });

  it('marks the refused row, counts the errors in the section and reopens it', async () => {
    const user = userEvent.setup();
    withAddresses(SEDE, CASA);
    updateChurchSettings.mockRejectedValue(
      refusedSave({
        fieldErrors: [
          {
            field: 'addresses.1.street',
            code: 'ADDRESS_REQUIRED',
            message: 'Preencha este campo.',
          },
          {
            field: 'addresses.1.cep',
            code: 'ADDRESS_CEP_INVALID',
            message: 'O CEP deve ter 8 dígitos.',
          },
        ],
      }),
    );
    renderSettings();
    await nameField();
    await user.click(
      screen.getByRole('switch', {
        name: m.church_settings_address_public_toggle({
          name: 'Casa do Marcos',
        }),
      }),
    );
    await user.click(
      screen.getByRole('button', {
        name: new RegExp(m.church_settings_section_address()),
      }),
    );

    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );

    expect(
      await screen.findByText(
        m.church_settings_address_row_errors_many({ count: 2 }),
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(m.church_settings_section_errors_many({ count: 2 })),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', {
        name: m.church_settings_address_edit({ name: 'Casa do Marcos' }),
      }),
    );
    expect(
      within(await screen.findByRole('dialog')).getByText(
        'O CEP deve ter 8 dígitos.',
      ),
    ).toBeInTheDocument();
  });
});

const SOCIAL_PRELOADED = [
  {
    url: 'https://instagram.com/semente',
    network: 'instagram',
    description: null,
  },
  {
    url: 'https://youtube.com/@semente',
    network: 'youtube',
    description: 'Cultos',
  },
] as const;

/** The open window, once it has taken focus: typing earlier would lose keys. */
async function openedWindow() {
  const dialog = await screen.findByRole('dialog');
  await waitFor(() =>
    expect(dialog.contains(document.activeElement)).toBe(true),
  );
  return within(dialog);
}

/** The window a line's pencil or an add button opens. */
async function openWindow(
  user: ReturnType<typeof userEvent.setup>,
  button: string,
) {
  await user.click(await screen.findByRole('button', { name: button }));
  return openedWindow();
}

/** Stages what the open window holds into the form. */
async function confirmWindow(
  user: ReturnType<typeof userEvent.setup>,
  button = m.church_settings_address_confirm_edit(),
) {
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: button }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

const editLink = (name: string) => m.church_settings_social_edit({ name });
const editContact = (position: number) =>
  m.church_settings_contact_edit({ position });
const LINK = () => ({ name: m.church_settings_social_url() });

async function addNetwork(
  user: ReturnType<typeof userEvent.setup>,
  label: string,
) {
  await user.click(
    await screen.findByRole('button', { name: m.church_settings_social_add() }),
  );
  await user.click(await screen.findByRole('menuitem', { name: label }));
  await openedWindow();
}

describe('Church Settings social links', () => {
  it('shows a dashed empty state and, from the network menu, pre-fills the address start', async () => {
    const user = userEvent.setup();
    renderSettings();
    expect(
      await screen.findByText(m.church_settings_social_empty()),
    ).toBeInTheDocument();

    await addNetwork(user, 'Instagram');

    expect(screen.getByRole('textbox', LINK())).toHaveValue(
      'https://instagram.com/',
    );
    expect(
      screen.getByRole('combobox', {
        name: m.church_settings_social_network(),
      }),
    ).toHaveTextContent('Instagram');
    await user.type(screen.getByRole('textbox', LINK()), 'semente');
    await confirmWindow(user, m.church_settings_address_confirm_add());
    expect(saveBar()).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );
    await waitFor(() =>
      expect(updateChurchSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          socialLinks: [
            {
              url: 'https://instagram.com/semente',
              description: '',
              group: null,
            },
          ],
        }),
      ),
    );
  });

  it('keeps the row selector in agreement with the typed URL, and "Colar um link…" starts empty', async () => {
    const user = userEvent.setup();
    renderSettings();
    await screen.findByText(m.church_settings_social_empty());

    await addNetwork(user, m.church_settings_social_paste());
    const url = screen.getByRole('textbox', LINK());
    const network = screen.getByRole('combobox', {
      name: m.church_settings_social_network(),
    });
    expect(url).toHaveValue('');
    expect(network).toHaveTextContent(
      m.church_settings_social_network_unknown(),
    );

    await user.type(url, 'https://t.me/semente');
    expect(network).toHaveTextContent('Telegram');
    await user.clear(url);
    await user.type(url, 'https://example.com/x');
    expect(network).toHaveTextContent(
      m.church_settings_social_network_unknown(),
    );
    await user.clear(url);
    await user.type(url, 'https://chat.whatsapp.com/abc');
    expect(network).toHaveTextContent('Grupo do WhatsApp');
  });

  it('keeps the typed link when its network is picked again or changed, and pre-fills only an empty link', async () => {
    const user = userEvent.setup();
    getChurchSettings.mockResolvedValue({
      ...SAVED,
      socialLinks: [
        { url: 'https://t.me/semente', network: 'telegram', description: null },
        { url: 'https://example.com/x', network: null, description: null },
      ],
    });
    renderSettings();
    await nameField();
    const url = () => screen.getByRole('textbox', LINK());
    const pick = async (label: string) => {
      await user.click(
        screen.getByRole('combobox', {
          name: m.church_settings_social_network(),
        }),
      );
      await user.click(await screen.findByRole('option', { name: label }));
    };
    await openWindow(user, editLink('Telegram'));

    await pick('Telegram');
    expect(url()).toHaveValue('https://t.me/semente');

    await pick('Instagram');
    expect(url()).toHaveValue('https://instagram.com/semente');
    await pick('YouTube');
    expect(url()).toHaveValue('https://youtube.com/@semente');

    await user.clear(url());
    await pick('Kwai');
    expect(url()).toHaveValue('https://kwai.com/@');
    await confirmWindow(user);

    await openWindow(
      user,
      editLink(m.church_settings_social_untitled({ position: 2 })),
    );
    await pick('Facebook');
    expect(url()).toHaveValue('https://example.com/x');
  });

  it('allows several links on one network with descriptions, and counts them as public', async () => {
    const user = userEvent.setup();
    renderSettings();
    await screen.findByText(m.church_settings_social_empty());

    await addNetwork(user, 'YouTube');
    await user.type(screen.getByRole('textbox', LINK()), 'igreja');
    await confirmWindow(user, m.church_settings_address_confirm_add());
    await addNetwork(user, 'YouTube');
    await user.type(screen.getByRole('textbox', LINK()), 'pastor');
    await user.type(
      screen.getByRole('textbox', {
        name: m.church_settings_social_description(),
      }),
      'Canal do pastor',
    );
    await confirmWindow(user, m.church_settings_address_confirm_add());

    expect(
      screen.getByTestId('church-settings-public-count'),
    ).toHaveTextContent('5');
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );
    await waitFor(() =>
      expect(updateChurchSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          socialLinks: [
            {
              url: 'https://youtube.com/@igreja',
              description: '',
              group: null,
            },
            {
              url: 'https://youtube.com/@pastor',
              description: 'Canal do pastor',
              group: null,
            },
          ],
        }),
      ),
    );
  });

  it('reorders and deletes with accessible move controls', async () => {
    const user = userEvent.setup();
    getChurchSettings.mockResolvedValue({
      ...SAVED,
      socialLinks: SOCIAL_PRELOADED,
    });
    renderSettings();
    await nameField();

    expect(
      screen.getByRole('button', {
        name: m.church_settings_social_move_up({ name: 'Instagram' }),
      }),
    ).toBeDisabled();
    await user.click(
      screen.getByRole('button', {
        name: m.church_settings_social_move_down({ name: 'Instagram' }),
      }),
    );
    const [first, second] = screen.getAllByTestId('church-social-row');
    expect(first).toHaveTextContent('https://youtube.com/@semente');
    expect(second).toHaveTextContent('https://instagram.com/semente');

    await user.click(
      screen.getByRole('button', {
        name: m.church_settings_social_delete({ name: 'YouTube' }),
      }),
    );
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );
    await waitFor(() =>
      expect(updateChurchSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          socialLinks: [
            {
              url: 'https://instagram.com/semente',
              description: '',
              group: null,
            },
          ],
        }),
      ),
    );
  });

  it('shows the unsupported-network and wa.me refusals on their rows, counts them and clears on edit', async () => {
    const user = userEvent.setup();
    getChurchSettings.mockResolvedValue({
      ...SAVED,
      socialLinks: SOCIAL_PRELOADED,
    });
    updateChurchSettings.mockRejectedValue(
      refusedSave({
        fieldErrors: [
          {
            field: 'socialLinks.0.url',
            code: 'SOCIAL_LINK_UNSUPPORTED',
            message: 'Rede não suportada, fale com o suporte.',
          },
          {
            field: 'socialLinks.1.url',
            code: 'SOCIAL_LINK_USE_CONTACT',
            message:
              'Links wa.me são números de telefone: adicione como Contato.',
          },
        ],
      }),
    );
    renderSettings();
    await nameField();
    await openWindow(user, editLink('Instagram'));
    await user.type(
      screen.getByRole('textbox', {
        name: m.church_settings_social_description(),
      }),
      ' x',
    );
    await confirmWindow(user);
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );

    expect(
      await screen.findByText('Rede não suportada, fale com o suporte.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Links wa.me são números de telefone: adicione como Contato.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(m.church_settings_section_errors_many({ count: 2 })),
    ).toBeInTheDocument();

    // The window marks the refused field; applying a change clears the row.
    await openWindow(user, editLink('Instagram'));
    expect(screen.getByRole('textbox', LINK())).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await user.type(screen.getByRole('textbox', LINK()), '1');
    await confirmWindow(user);
    expect(
      screen.queryByText('Rede não suportada, fale com o suporte.'),
    ).toBeNull();
  });
});

describe('Church Settings preview addresses', () => {
  const ANEXO = { ...SEDE, id: 'a3', label: 'Anexo', isMain: false };

  afterEach(() => vi.restoreAllMocks());

  async function openPreview(user: ReturnType<typeof userEvent.setup>) {
    await nameField();
    await user.click(
      screen.getByRole('button', { name: m.church_settings_show_preview() }),
    );
    return screen.findByRole('dialog', {
      name: m.church_settings_preview_title(),
    });
  }

  it('lists public addresses with the Main Address first, hides private ones and links Como chegar', async () => {
    const user = userEvent.setup();
    withAddresses(ANEXO, CASA, SEDE);
    renderSettings();

    const drawer = await openPreview(user);

    const labels = within(drawer)
      .getAllByRole('listitem')
      .filter((item) => item.textContent?.includes('Rua das Flores'))
      .map((item) => item.querySelector('p')?.textContent);
    expect(labels).toEqual(['Templo', 'Anexo']);
    expect(within(drawer).queryByText('Casa do Marcos')).toBeNull();
    const links = within(drawer).getAllByRole('link', {
      name: m.church_settings_preview_directions(),
    });
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute(
      'href',
      'https://www.google.com/maps/dir/?api=1&destination=-22.9,-47.06',
    );
  });

  it('picks the link by device', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
    );
    withAddresses(SEDE);
    renderSettings();

    const drawer = await openPreview(user);

    expect(
      within(drawer).getByRole('link', {
        name: m.church_settings_preview_directions(),
      }),
    ).toHaveAttribute('href', 'https://maps.apple.com/?daddr=-22.9,-47.06');
  });

  it('copies the formatted address', async () => {
    const user = userEvent.setup();
    withAddresses(SEDE);
    renderSettings();
    const drawer = await openPreview(user);
    const writeText = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockResolvedValue();

    await user.click(
      within(drawer).getByRole('button', {
        name: m.church_settings_preview_copy_address(),
      }),
    );

    expect(writeText).toHaveBeenCalledWith(
      'Rua das Flores, 120, Centro, Campinas - SP',
    );
  });
});

describe('Church Contacts section', () => {
  const PHONE = {
    kind: 'phone' as const,
    phoneType: 'mobile' as const,
    value: '+5511987654321',
    description: 'Secretaria',
    isWhatsApp: true,
    isPublic: false,
    group: null,
  };
  const EMAIL = {
    kind: 'email' as const,
    phoneType: null,
    value: 'a@igreja.org',
    description: null,
    isWhatsApp: false,
    isPublic: false,
    group: null,
  };

  function rows() {
    return screen.getAllByTestId('church-contact-row');
  }

  it('adds a private mobile contact with + Contato and saves it in the one request', async () => {
    const user = userEvent.setup();
    renderSettings();
    await nameField();
    expect(screen.getByText(m.church_settings_contacts_empty())).toBeVisible();

    await user.click(
      screen.getByRole('button', { name: m.church_settings_contacts_add() }),
    );
    const dialog = await openedWindow();
    const add = dialog.getByRole('button', {
      name: m.church_settings_address_confirm_add(),
    });
    // No line without a value.
    expect(add).toBeDisabled();
    await user.type(
      dialog.getByRole('textbox', {
        name: m.church_settings_contact_phone_label(),
      }),
      '11987654321',
    );
    await user.type(
      dialog.getByRole('textbox', {
        name: m.church_settings_contact_description_label(),
      }),
      'Secretaria',
    );
    await user.click(
      dialog.getByRole('checkbox', {
        name: m.church_settings_contact_whatsapp(),
      }),
    );
    await confirmWindow(user, m.church_settings_address_confirm_add());
    expect(rows()[0]).toHaveTextContent('11987654321');
    expect(rows()[0]).toHaveTextContent('Celular · WhatsApp · Secretaria');
    expect(within(rows()[0] as HTMLElement).queryByRole('textbox')).toBeNull();
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );

    await waitFor(() =>
      expect(updateChurchSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          contacts: [
            {
              kind: 'phone',
              phoneType: 'mobile',
              value: '11987654321',
              description: 'Secretaria',
              isWhatsApp: true,
              isPublic: false,
              group: null,
            },
          ],
        }),
      ),
    );
  });

  it('switching the type to email drops the WhatsApp mark option', async () => {
    const user = userEvent.setup();
    getChurchSettings.mockResolvedValue({ ...SAVED, contacts: [PHONE] });
    renderSettings();
    await nameField();

    const dialog = await openWindow(user, editContact(1));
    await user.click(
      dialog.getByRole('combobox', {
        name: m.church_settings_contact_kind_label(),
      }),
    );
    await user.click(
      await screen.findByRole('option', {
        name: m.church_settings_contact_kind_email(),
      }),
    );

    expect(
      dialog.queryByRole('checkbox', {
        name: m.church_settings_contact_whatsapp(),
      }),
    ).not.toBeInTheDocument();
    expect(
      dialog.getByRole('textbox', {
        name: m.church_settings_contact_email_label(),
      }),
    ).toBeInTheDocument();
  });

  it('asks before making a contact public and moves the header counts and the preview only on confirm', async () => {
    const user = userEvent.setup();
    getChurchSettings.mockResolvedValue({ ...SAVED, contacts: [PHONE] });
    renderSettings();
    await nameField();
    const publicSwitch = within(rows()[0]).getByRole('switch', {
      name: m.church_settings_contact_public(),
    });
    expect(
      screen.getByTestId('church-settings-admin-only-count'),
    ).toHaveTextContent('1');
    expect(
      screen.getByTestId('church-preview-admin-contacts'),
    ).toHaveTextContent('(11) 98765-4321');

    await user.click(publicSwitch);
    await user.click(
      await screen.findByRole('button', {
        name: m.church_settings_contact_public_confirm_cancel(),
      }),
    );
    expect(publicSwitch).not.toBeChecked();
    expect(saveBar()).not.toBeInTheDocument();

    await user.click(publicSwitch);
    await user.click(
      await screen.findByRole('button', {
        name: m.church_settings_contact_public_confirm_action(),
      }),
    );

    expect(publicSwitch).toBeChecked();
    expect(
      screen.getByTestId('church-settings-public-count'),
    ).toHaveTextContent('4');
    expect(
      screen.getByTestId('church-settings-admin-only-count'),
    ).toHaveTextContent('0');
    expect(
      screen.getByTestId('church-preview-public-contacts'),
    ).toHaveTextContent('(11) 98765-4321');
  });

  it('making a contact private again needs no confirmation', async () => {
    const user = userEvent.setup();
    getChurchSettings.mockResolvedValue({
      ...SAVED,
      contacts: [{ ...PHONE, isPublic: true }],
    });
    renderSettings();
    await nameField();

    await user.click(
      within(rows()[0]).getByRole('switch', {
        name: m.church_settings_contact_public(),
      }),
    );

    expect(
      screen.queryByText(m.church_settings_contact_public_confirm_title()),
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId('church-settings-admin-only-count'),
    ).toHaveTextContent('1');
  });

  it('gives every row and section control a 44 px touch target on a phone', async () => {
    // The component setup answers every media query as matching: a phone.
    getChurchSettings.mockResolvedValue({
      ...SAVED,
      contacts: [PHONE, EMAIL],
      contactGroups: [],
    });
    renderSettings();
    await nameField();

    for (const name of [
      m.church_settings_contact_move_up({ position: 2 }),
      m.church_settings_contact_move_down({ position: 1 }),
    ]) {
      expect(screen.getByRole('button', { name })).toHaveClass('size-11');
    }
    expect(
      screen.getByRole('button', { name: m.church_settings_slug_generate() }),
    ).toHaveClass('h-11');
  });

  it('reorders with the move controls and saves the new order', async () => {
    const user = userEvent.setup();
    getChurchSettings.mockResolvedValue({
      ...SAVED,
      contacts: [PHONE, EMAIL],
    });
    renderSettings();
    await nameField();

    await user.click(
      screen.getByRole('button', {
        name: m.church_settings_contact_move_up({ position: 2 }),
      }),
    );
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );

    await waitFor(() => expect(updateChurchSettings).toHaveBeenCalled());
    const [{ contacts }] = updateChurchSettings.mock.calls[0];
    expect(contacts.map((c: { kind: string }) => c.kind)).toEqual([
      'email',
      'phone',
    ]);
    expect(
      screen.getByRole('button', {
        name: m.church_settings_contact_move_up({ position: 1 }),
      }),
    ).toBeDisabled();
  });

  it('marks the refused row, opens the section, counts it, and clears it on edit', async () => {
    const user = userEvent.setup();
    getChurchSettings.mockResolvedValue({
      ...SAVED,
      contacts: [PHONE, { ...PHONE, value: '+5511912345678' }],
    });
    updateChurchSettings.mockRejectedValue(
      refusedSave({
        fieldErrors: [
          {
            field: 'contacts.1.value',
            code: 'CONTACT_PHONE_INVALID',
            message: 'Informe um telefone brasileiro válido, com DDD.',
          },
        ],
      }),
    );
    renderSettings();
    await nameField();
    const phone = () =>
      screen.getByRole('textbox', {
        name: m.church_settings_contact_phone_label(),
      });
    const retype = async (position: number) => {
      await openWindow(user, editContact(position));
      await user.type(phone(), '9');
      await confirmWindow(user);
    };

    await retype(2);
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );

    // The line says what is wrong without opening anything.
    expect(
      await within(rows()[1] as HTMLElement).findByText(
        'Informe um telefone brasileiro válido, com DDD.',
      ),
    ).toBeInTheDocument();
    expect(rows()[0]).not.toHaveTextContent('Informe um telefone');
    await openWindow(user, editContact(2));
    expect(phone()).toHaveAttribute('aria-invalid', 'true');
    await user.type(phone(), '0');
    await confirmWindow(user);

    expect(rows()[1]).not.toHaveTextContent('Informe um telefone');
  });

  it('clears only the edited row of a list, keeping the other rows marked', async () => {
    const user = userEvent.setup();
    getChurchSettings.mockResolvedValue({
      ...SAVED,
      contacts: [PHONE, { ...PHONE, value: '+5511912345678' }],
    });
    updateChurchSettings.mockRejectedValue(
      refusedSave({
        fieldErrors: [0, 1].map((row) => ({
          field: `contacts.${row}.value`,
          code: 'CONTACT_PHONE_INVALID',
          message: `Telefone ${row} inválido.`,
        })),
      }),
    );
    renderSettings();
    await nameField();
    const retype = async (position: number) => {
      await openWindow(user, editContact(position));
      await user.type(
        screen.getByRole('textbox', {
          name: m.church_settings_contact_phone_label(),
        }),
        '9',
      );
      await confirmWindow(user);
    };
    await retype(2);
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );
    await screen.findByText('Telefone 0 inválido.');

    await retype(1);

    expect(screen.queryByText('Telefone 0 inválido.')).toBeNull();
    expect(screen.getByText('Telefone 1 inválido.')).toBeInTheDocument();
  });
});

describe('Church Settings legal profile', () => {
  const LEGAL = {
    legalName: 'Igreja Semente Ltda',
    cnpj: '11222333000181',
    isPublic: false,
  };

  it('starts empty with the Público toggle off and counts nothing', async () => {
    renderSettings();

    expect(
      await screen.findByRole('textbox', {
        name: m.church_settings_legal_name_label(),
      }),
    ).toHaveValue('');
    expect(
      screen.getByRole('switch', {
        name: m.church_settings_legal_public_toggle(),
      }),
    ).not.toBeChecked();
    expect(
      screen.getByTestId('church-settings-admin-only-count'),
    ).toHaveTextContent('0');
  });

  it('shows the saved profile with a masked CNPJ and counts it as admin-only', async () => {
    getChurchSettings.mockResolvedValue({ ...SAVED, legalProfile: LEGAL });
    renderSettings();

    expect(
      await screen.findByRole('textbox', {
        name: m.church_settings_legal_cnpj_label(),
      }),
    ).toHaveValue('11.222.333/0001-81');
    expect(
      screen.getByTestId('church-settings-admin-only-count'),
    ).toHaveTextContent('1');
  });

  it('masks a saved CNPJ with letters and opens a keyboard that types them', async () => {
    getChurchSettings.mockResolvedValue({
      ...SAVED,
      legalProfile: { ...LEGAL, cnpj: '12ABC34501DE35' },
    });
    renderSettings();

    const cnpj = await screen.findByRole('textbox', {
      name: m.church_settings_legal_cnpj_label(),
    });
    expect(cnpj).toHaveValue('12.ABC.345/01DE-35');
    expect(cnpj).not.toHaveAttribute('inputmode');
    expect(cnpj).toHaveAttribute('autocapitalize', 'characters');
  });

  it('previews a CNPJ typed in small letters as visitors will read it', async () => {
    const user = userEvent.setup();
    getChurchSettings.mockResolvedValue({
      ...SAVED,
      legalProfile: { ...LEGAL, cnpj: '', isPublic: true },
    });
    renderSettings();

    await user.type(
      await screen.findByRole('textbox', {
        name: m.church_settings_legal_cnpj_label(),
      }),
      '12abc34501de35',
    );

    expect(
      screen.getByText('CNPJ 12.ABC.345/01DE-35', { exact: false }),
    ).toBeInTheDocument();
  });

  it('moves the legal profile between the header chips with the Público toggle, and saves it', async () => {
    const user = userEvent.setup();
    renderSettings();
    await user.type(
      await screen.findByRole('textbox', {
        name: m.church_settings_legal_name_label(),
      }),
      'Igreja Semente Ltda',
    );
    await user.type(
      screen.getByRole('textbox', {
        name: m.church_settings_legal_cnpj_label(),
      }),
      '11.222.333/0001-81',
    );
    const publicBefore = Number(
      screen.getByTestId('church-settings-public-count').textContent,
    );
    expect(
      screen.getByTestId('church-settings-admin-only-count'),
    ).toHaveTextContent('1');

    await user.click(
      screen.getByRole('switch', {
        name: m.church_settings_legal_public_toggle(),
      }),
    );

    expect(
      screen.getByTestId('church-settings-admin-only-count'),
    ).toHaveTextContent('0');
    expect(
      screen.getByTestId('church-settings-public-count'),
    ).toHaveTextContent(String(publicBefore + 1));
    expect(
      screen.getByText('CNPJ 11.222.333/0001-81', { exact: false }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );
    await waitFor(() =>
      expect(updateChurchSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          legalProfile: {
            legalName: 'Igreja Semente Ltda',
            cnpj: '11.222.333/0001-81',
            isPublic: true,
          },
        }),
      ),
    );
  });

  it('keeps the legal profile out of the preview while it is private', async () => {
    getChurchSettings.mockResolvedValue({ ...SAVED, legalProfile: LEGAL });
    renderSettings();

    await screen.findByRole('textbox', {
      name: m.church_settings_legal_cnpj_label(),
    });

    expect(screen.queryByText(/CNPJ 11\.222/)).not.toBeInTheDocument();
  });

  it('marks the refused CNPJ, counts it on the section and clears it on edit', async () => {
    const user = userEvent.setup();
    updateChurchSettings.mockRejectedValue(
      refusedSave({
        fieldErrors: [
          {
            field: 'legalProfile.cnpj',
            code: 'CNPJ_TAKEN',
            message: 'Este CNPJ já está cadastrado; fale com o suporte.',
          },
        ],
      }),
    );
    renderSettings();
    await user.type(
      await screen.findByRole('textbox', {
        name: m.church_settings_legal_name_label(),
      }),
      'Igreja',
    );
    const cnpj = screen.getByRole('textbox', {
      name: m.church_settings_legal_cnpj_label(),
    });
    await user.type(cnpj, '11222333000181');
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );

    expect(
      await screen.findByText(
        'Este CNPJ já está cadastrado; fale com o suporte.',
      ),
    ).toBeInTheDocument();
    expect(cnpj).toHaveAttribute('aria-invalid', 'true');
    expect(
      within(
        screen.getByRole('button', {
          name: new RegExp(m.church_settings_section_legal()),
        }),
      ).getByText(m.church_settings_section_errors_one()),
    ).toBeInTheDocument();

    await user.type(cnpj, '0');

    expect(cnpj).not.toHaveAttribute('aria-invalid', 'true');
  });
});

describe('Contact Groups', () => {
  const PUBLIC_PHONE = {
    kind: 'phone' as const,
    phoneType: 'mobile' as const,
    value: '+5511987654321',
    description: 'Secretaria',
    isWhatsApp: false,
    isPublic: true,
    group: null,
  };
  const LOUVOR_EMAIL = {
    kind: 'email' as const,
    phoneType: null,
    value: 'louvor@igreja.org',
    description: null,
    isWhatsApp: false,
    isPublic: true,
    group: 'Louvor',
  };
  const HELENA_LINK = {
    url: 'https://instagram.com/helena',
    network: 'instagram' as const,
    description: null,
    group: 'Pastora Helena',
  };
  const GROUPED = {
    ...SAVED,
    contacts: [LOUVOR_EMAIL, PUBLIC_PHONE],
    socialLinks: [HELENA_LINK],
    contactGroups: ['Pastora Helena', 'Louvor'],
  };

  function groupBlocks() {
    return screen.getAllByTestId('church-preview-group');
  }

  it('shows each group with its public contacts and links together, "Da igreja" first', async () => {
    getChurchSettings.mockResolvedValue(GROUPED);
    renderSettings();
    await nameField();

    const [church, helena, louvor] = groupBlocks();
    expect(church).toHaveTextContent(m.church_settings_preview_group_church());
    expect(church).toHaveTextContent('(11) 98765-4321');
    expect(helena).toHaveTextContent('Instagram');
    expect(louvor).toHaveTextContent('louvor@igreja.org');
    expect(groupBlocks()).toHaveLength(3);
  });

  it('suggests existing groups, creates one from a typed name and saves the group of each row', async () => {
    const user = userEvent.setup();
    getChurchSettings.mockResolvedValue(GROUPED);
    renderSettings();
    await nameField();

    await openWindow(user, editContact(2));
    expect(
      document.querySelectorAll(`option[value="Pastora Helena"]`).length,
    ).toBeGreaterThan(0);
    await user.type(
      screen.getByRole('combobox', { name: m.church_settings_group_label() }),
      'Jovens',
    );
    await confirmWindow(user);
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );

    await waitFor(() =>
      expect(updateChurchSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          contacts: [
            expect.objectContaining({ group: 'Louvor' }),
            expect.objectContaining({ group: 'Jovens' }),
          ],
          socialLinks: [expect.objectContaining({ group: 'Pastora Helena' })],
          contactGroups: ['Pastora Helena', 'Louvor', 'Jovens'],
        }),
      ),
    );
  });

  it('renames a group from the preview on every member and keeps its place', async () => {
    const user = userEvent.setup();
    getChurchSettings.mockResolvedValue(GROUPED);
    renderSettings();
    await nameField();

    const rename = screen.getByRole('textbox', {
      name: m.church_settings_preview_group_rename({ name: 'Louvor' }),
    });
    await user.clear(rename);
    await user.type(rename, 'Banda{Enter}');
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );

    await waitFor(() =>
      expect(updateChurchSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          contacts: [
            expect.objectContaining({ group: 'Banda' }),
            expect.objectContaining({ group: null }),
          ],
          contactGroups: ['Pastora Helena', 'Banda'],
        }),
      ),
    );
  });

  it('reorders groups from the preview and saves the new order', async () => {
    const user = userEvent.setup();
    getChurchSettings.mockResolvedValue(GROUPED);
    renderSettings();
    await nameField();

    await user.click(
      screen.getByRole('button', {
        name: m.church_settings_preview_group_move_down({
          name: 'Pastora Helena',
        }),
      }),
    );

    const [, first, second] = groupBlocks();
    expect(first).toHaveTextContent('louvor@igreja.org');
    expect(second).toHaveTextContent('Instagram');
    await user.click(
      screen.getByRole('button', { name: m.church_settings_save() }),
    );
    await waitFor(() =>
      expect(updateChurchSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          contactGroups: ['Louvor', 'Pastora Helena'],
        }),
      ),
    );
  });

  it('keeps a group of only private contacts renamable and in the move order, marked as not public', async () => {
    const user = userEvent.setup();
    getChurchSettings.mockResolvedValue({
      ...GROUPED,
      contacts: [
        LOUVOR_EMAIL,
        PUBLIC_PHONE,
        {
          ...LOUVOR_EMAIL,
          value: 'diacono@igreja.org',
          isPublic: false,
          group: 'Diaconia',
        },
      ],
      contactGroups: ['Pastora Helena', 'Diaconia', 'Louvor'],
    });
    renderSettings();
    await nameField();

    const [, , diaconia] = groupBlocks();
    expect(diaconia).toHaveTextContent(
      m.church_settings_preview_group_private_only(),
    );
    expect(diaconia).not.toHaveTextContent('diacono@igreja.org');
    expect(
      screen.getByRole('textbox', {
        name: m.church_settings_preview_group_rename({ name: 'Diaconia' }),
      }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', {
        name: m.church_settings_preview_group_move_down({
          name: 'Pastora Helena',
        }),
      }),
    );

    const [, first, second] = groupBlocks();
    expect(first).toHaveTextContent(
      m.church_settings_preview_group_private_only(),
    );
    expect(second).toHaveTextContent('Instagram');
  });
});
