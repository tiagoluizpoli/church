import { m } from '@church/i18n/messages';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import UserMenu from '@/components/user-menu';
import { AccountPhotoSection } from '@/features/core/account/components/account-photo-section';
import { authClient } from '@/lib/auth-client';
import { stubImageLoading } from '@/tests/setup/fake-image';
import { atViewportWidth } from '@/tests/setup/viewport';
import { accountApi } from '@/utils/api-instances';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...props }: { children: ReactNode; to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ invalidate }),
}));

vi.mock('@/lib/auth-client', () => ({
  authClient: { getSession: vi.fn(), signOut: vi.fn() },
}));

vi.mock('@/utils/api-instances', () => ({
  accountApi: {
    getAccountPhoto: vi.fn(),
    uploadAccountPhoto: vi.fn(),
    removeAccountPhoto: vi.fn(),
  },
}));

const USER = {
  id: 'user-marta',
  name: 'Marta Leme',
  email: 'marta@example.test',
};
const FIRST_PHOTO = 'https://storage.test/public/users/user-marta/photo/1.webp';
const SECOND_PHOTO =
  'https://storage.test/public/users/user-marta/photo/2.webp';
const MB = 1024 * 1024;
const api = vi.mocked(accountApi);
const drawImage = vi.fn();
const invalidate = vi.hoisted(() => vi.fn());
let canvasSizes: [number, number][] = [];

beforeEach(() => {
  canvasSizes = [];
  drawImage.mockReset();
  stubImageLoading({ width: 1000, height: 800 });
  URL.createObjectURL = vi.fn(() => 'blob:photo');
  URL.revokeObjectURL = vi.fn();
  vi.mocked(authClient.getSession).mockResolvedValue({
    data: { user: USER, session: {} },
    error: null,
  } as never);
  api.getAccountPhoto.mockResolvedValue({ photoUrl: null });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
  } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
    'data:image/png;base64,preview',
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    callback: BlobCallback,
  ) {
    canvasSizes.push([this.width, this.height]);
    callback(new Blob(['png'], { type: 'image/png' }));
  });
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The section and the user menu on one cache, as "Minha conta" shows them. */
function renderPage(
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  render(
    <QueryClientProvider client={client}>
      <UserMenu />
      <AccountPhotoSection userId={USER.id} name={USER.name} />
    </QueryClientProvider>,
  );
}

function picture(type = 'image/jpeg', bytes = 8): File {
  const file = new File([new Uint8Array(8)], 'photo.jpg', { type });
  Object.defineProperty(file, 'size', { value: bytes });
  return file;
}

async function menuPhoto() {
  const trigger = await screen.findByRole('button', {
    name: m.user_menu_account_label({ name: USER.name }),
  });
  return trigger.querySelector('img');
}

async function pick(file: File) {
  fireEvent.change(await screen.findByLabelText(m.account_photo_file()), {
    target: { files: [file] },
  });
}

/** Picks a 1000×800 picture and lets the crop stage decode it. */
async function openCrop() {
  await pick(picture());
  const image = await screen.findByTestId('photo-crop-image');
  Object.defineProperty(image, 'naturalWidth', { value: 1000 });
  Object.defineProperty(image, 'naturalHeight', { value: 800 });
  fireEvent.load(image);
}

/** Opens the crop on a picture and confirms it. */
async function addPhoto(user: ReturnType<typeof userEvent.setup>) {
  await openCrop();
  await user.click(
    screen.getByRole('button', { name: m.account_photo_crop_confirm() }),
  );
}

function apiError(status: number, error: string): AxiosError {
  const response: AxiosResponse = {
    status,
    statusText: String(status),
    data: { error, message: 'server text' },
    headers: {},
    config: { headers: new AxiosHeaders() },
  };
  return new AxiosError(
    'Request failed',
    undefined,
    undefined,
    undefined,
    response,
  );
}

describe('the Foto section on "Minha conta"', () => {
  it('lists the accepted types on the picker', async () => {
    renderPage();

    expect(
      await screen.findByLabelText(m.account_photo_file()),
    ).toHaveAttribute('accept', 'image/png,image/jpeg,image/webp');
    expect(screen.getByText(m.account_photo_formats())).toBeVisible();
  });

  it('crops a square and sends at most 256 px; the menu follows without a reload', async () => {
    const user = userEvent.setup();
    api.uploadAccountPhoto.mockResolvedValue({ photoUrl: FIRST_PHOTO });
    renderPage();
    expect(await menuPhoto()).toBeNull();
    await screen.findByRole('button', { name: m.account_photo_add() });

    // The section and the menu each read once on mount; the upload adds none.
    const reads = api.getAccountPhoto.mock.calls.length;
    await openCrop();
    expect(await screen.findByTestId('photo-crop-frame')).not.toHaveClass(
      'rounded-full',
    );
    await user.click(
      screen.getByRole('button', { name: m.account_photo_crop_confirm() }),
    );

    expect(canvasSizes).toEqual([[256, 256]]);
    // The whole 800 px height, centred: a square from x = 100.
    expect(drawImage).toHaveBeenLastCalledWith(
      expect.anything(),
      100,
      0,
      800,
      800,
      0,
      0,
      256,
      256,
    );
    const sent = api.uploadAccountPhoto.mock.calls[0]?.[0].file as File;
    expect(sent.type).toBe('image/png');
    await waitFor(async () =>
      expect(await menuPhoto()).toHaveAttribute('src', FIRST_PHOTO),
    );
    expect(
      screen.getByRole('button', { name: m.account_photo_replace() }),
    ).toBeVisible();
    expect(api.getAccountPhoto).toHaveBeenCalledTimes(reads);
  });

  it('changes the photo, and the menu shows the new one', async () => {
    const user = userEvent.setup();
    api.getAccountPhoto.mockResolvedValue({ photoUrl: FIRST_PHOTO });
    api.uploadAccountPhoto.mockResolvedValue({ photoUrl: SECOND_PHOTO });
    renderPage();
    await screen.findByRole('button', { name: m.account_photo_replace() });

    await addPhoto(user);

    await waitFor(async () =>
      expect(await menuPhoto()).toHaveAttribute('src', SECOND_PHOTO),
    );
  });

  it('removes the photo, and the menu goes back to the initials', async () => {
    const user = userEvent.setup();
    api.getAccountPhoto.mockResolvedValue({ photoUrl: FIRST_PHOTO });
    api.removeAccountPhoto.mockResolvedValue({ photoUrl: null });
    renderPage();
    await waitFor(async () =>
      expect(await menuPhoto()).toHaveAttribute('src', FIRST_PHOTO),
    );

    await user.click(
      screen.getByRole('button', { name: m.account_photo_remove() }),
    );

    await waitFor(async () => expect(await menuPhoto()).toBeNull());
    expect(
      screen.getByRole('button', {
        name: m.user_menu_account_label({ name: USER.name }),
      }),
    ).toHaveTextContent('ML');
    expect(screen.getByTestId('account-photo')).toHaveTextContent('ML');
    expect(api.removeAccountPhoto).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByRole('button', { name: m.account_photo_add() }),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: m.account_photo_remove() }),
    ).not.toBeInTheDocument();
  });

  it('refuses a file over 25 MB with the limit, and sends nothing', async () => {
    renderPage();

    await pick(picture('image/jpeg', 26 * MB));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.account_photo_pick_too_large({ limit: '25 MB' }),
    );
    expect(screen.queryByTestId('photo-crop-stage')).not.toBeInTheDocument();
    expect(api.uploadAccountPhoto).not.toHaveBeenCalled();
  });

  it('names the types that work for a file of another type, and sends nothing', async () => {
    renderPage();

    await pick(picture('application/pdf'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.account_photo_unreadable(),
    );
    expect(api.uploadAccountPhoto).not.toHaveBeenCalled();
  });

  it.each([
    [413, 'ACCOUNT_PHOTO_TOO_LARGE', () => m.error_account_photo_too_large()],
    [
      415,
      'ACCOUNT_PHOTO_UNSUPPORTED_TYPE',
      () => m.error_account_photo_unsupported_type(),
    ],
    [422, 'ACCOUNT_PHOTO_NOT_SQUARE', () => m.error_account_photo_not_square()],
    [422, 'ACCOUNT_PHOTO_TOO_SMALL', () => m.error_account_photo_too_small()],
    [429, 'RATE_LIMITED', () => m.account_photo_rate_limited()],
    [503, 'SERVICE_UNAVAILABLE', () => m.account_photo_failed()],
  ])('shows the translated message for a %i %s', async (status, code, message) => {
    const user = userEvent.setup();
    api.uploadAccountPhoto.mockRejectedValue(apiError(status, code));
    renderPage();

    await addPhoto(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(message());
    expect(await menuPhoto()).toBeNull();
  });
});

describe('the frame window and the keyboard (#2060)', () => {
  it.each([
    { way: 'Escape', leave: '{Escape}' },
    { way: 'Cancelar', leave: null },
  ])('gives the keyboard back to the button after $way', async ({ leave }) => {
    const user = userEvent.setup();
    renderPage();
    const button = await screen.findByRole('button', {
      name: m.account_photo_add(),
    });
    button.focus();

    await openCrop();
    // A native disabled button drops focus in a browser; jsdom would keep it.
    expect(button).not.toHaveAttribute('disabled');
    if (leave) await user.keyboard(leave);
    else {
      await user.click(
        screen.getByRole('button', { name: m.account_photo_crop_cancel() }),
      );
    }

    await waitFor(() => expect(button).toHaveFocus());
  });

  it('keeps the button focusable while the photo is checked and sent', async () => {
    const user = userEvent.setup();
    api.uploadAccountPhoto.mockReturnValue(new Promise(() => {}));
    renderPage();
    const button = await screen.findByRole('button', {
      name: m.account_photo_add(),
    });
    button.focus();

    await addPhoto(user);

    await waitFor(() =>
      expect(button).toHaveAttribute('aria-disabled', 'true'),
    );
    expect(button).not.toHaveAttribute('disabled');
    await waitFor(() => expect(button).toHaveFocus());
  });

  it('speaks of fingers on a touch screen, once', async () => {
    renderPage();
    await openCrop();

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(
      'Arraste para mover e use dois dedos para aproximar.',
    );
    expect(dialog).not.toHaveTextContent('roda do mouse');
    expect(dialog).not.toHaveTextContent(m.account_photo_crop_description());
  });

  it('keeps the mouse and keyboard text on a computer', async () => {
    atViewportWidth(1440);
    renderPage();
    await openCrop();

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(m.account_photo_crop_hint());
    expect(dialog).toHaveTextContent(m.account_photo_crop_description());
  });
});

describe('a change of person in another tab (#1773 B2)', () => {
  const OTHER = { id: 'user-joao', name: 'João Reis', email: 'j@example.test' };

  function signInElsewhere(user: typeof OTHER | null) {
    vi.mocked(authClient.getSession).mockResolvedValue({
      data: user ? { user, session: {} } : null,
      error: null,
    } as never);
  }

  it('sends no upload, drops the crop and says why', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('button', { name: m.account_photo_add() });
    await openCrop();
    signInElsewhere(OTHER);

    await user.click(
      screen.getByRole('button', { name: m.account_photo_crop_confirm() }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.account_photo_signed_in_elsewhere(),
    );
    expect(api.uploadAccountPhoto).not.toHaveBeenCalled();
    expect(screen.queryByTestId('photo-crop-stage')).not.toBeInTheDocument();
    expect(invalidate).toHaveBeenCalled();
  });

  it('sends no removal and says why', async () => {
    const user = userEvent.setup();
    api.getAccountPhoto.mockResolvedValue({ photoUrl: FIRST_PHOTO });
    renderPage();
    const removeButton = await screen.findByRole('button', {
      name: m.account_photo_remove(),
    });
    signInElsewhere(OTHER);

    await user.click(removeButton);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.account_photo_signed_in_elsewhere(),
    );
    expect(api.removeAccountPhoto).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalled();
  });

  it('sends nothing and shows the usual failure when the session cannot be read', async () => {
    const user = userEvent.setup();
    api.getAccountPhoto.mockResolvedValue({ photoUrl: FIRST_PHOTO });
    renderPage();
    const removeButton = await screen.findByRole('button', {
      name: m.account_photo_remove(),
    });
    vi.mocked(authClient.getSession).mockRejectedValue(new Error('offline'));

    await user.click(removeButton);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.account_photo_failed(),
    );
    expect(api.removeAccountPhoto).not.toHaveBeenCalled();
  });
});

describe('a photo that could not be read (#1773 T6)', () => {
  it('offers neither add nor remove while the photo is still being read', async () => {
    api.getAccountPhoto.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(
      await screen.findByRole('heading', { name: m.account_photo_title() }),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: m.account_photo_add() }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: m.account_photo_remove() }),
    ).not.toBeInTheDocument();
  });

  it('offers neither add nor remove, only a retry, until the photo is known', async () => {
    const user = userEvent.setup();
    // Every read fails until the retry: the menu mounts after the section and may read again.
    api.getAccountPhoto.mockRejectedValue(apiError(503, 'SERVICE_UNAVAILABLE'));
    renderPage();

    const failed = await screen.findByTestId('account-photo-load-error');
    expect(failed).toHaveTextContent(m.account_photo_load_error());
    expect(
      screen.queryByRole('button', { name: m.account_photo_add() }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: m.account_photo_remove() }),
    ).not.toBeInTheDocument();
    // The menu keeps its initials.
    expect(await menuPhoto()).toBeNull();
    api.getAccountPhoto.mockResolvedValue({ photoUrl: FIRST_PHOTO });

    await user.click(
      await screen.findByRole('button', { name: m.event_templates_retry() }),
    );

    expect(
      await screen.findByRole('button', { name: m.account_photo_remove() }),
    ).toBeVisible();
  });
});
