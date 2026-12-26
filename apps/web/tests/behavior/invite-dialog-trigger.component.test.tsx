import { m } from '@church/i18n/messages';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { InviteDialog } from '@/features/core/invitations/components/invite-dialog';

vi.mock('@/utils/api-instances', () => ({
  adminApi: { listMinistries: async () => ({ ministries: [] }) },
  invitationsApi: {},
}));
vi.mock('@/shared/hooks/use-caller-capabilities', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/shared/hooks/use-caller-capabilities')
  >()),
  useCallerCapabilities: () => ({ access: { can: () => false } }),
}));
vi.mock('@/shared/hooks/use-module-off', () => ({
  useModuleOff: () => false,
}));
vi.mock('@/shared/hooks/use-timezone', () => ({
  useTimezone: () => ({ churchTimezone: 'UTC' }),
}));

/** A page whose code or data is still on its way until the test says so. */
function held() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release: () => release() };
}

/** The button outside the Outlet, so it outlives every navigation. */
function renderTrigger() {
  const first = held();
  const next = held();
  const root = createRootRoute({
    component: () => (
      <>
        <InviteDialog />
        <Outlet />
      </>
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/',
        loader: () => first.promise,
      }),
      createRoute({
        getParentRoute: () => root,
        path: '/next',
        loader: () => next.promise,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    // The shell, and the button in it, show while a page is still loading.
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
    defaultPendingComponent: () => null,
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const trigger = () =>
    screen.findByRole('button', {
      name: m.invitations_invite_open(),
      // An open dialog hides the page behind it.
      hidden: true,
    });
  const go = (to: string) =>
    act(async () => {
      router.history.push(to);
    });
  return { router, first, next, trigger, go };
}

describe('Invite dialog trigger across navigations', () => {
  it('works on a first load, before any page has arrived', async () => {
    const { router, trigger } = renderTrigger();

    const button = await trigger();
    expect(router.state.resolvedLocation).toBeUndefined();
    expect(button).toBeEnabled();
  });

  it('is disabled while another page loads, and comes back on returning to this one', async () => {
    const { router, first, trigger, go } = renderTrigger();
    first.release();
    await waitFor(() => expect(router.state.resolvedLocation).toBeDefined());

    await go('/next');
    await waitFor(async () => expect(await trigger()).toBeDisabled());

    await go('/');
    await waitFor(async () => expect(await trigger()).toBeEnabled());
  });

  it('leaves an open dialog alone', async () => {
    const { router, first, trigger, go } = renderTrigger();
    first.release();
    await waitFor(() => expect(router.state.resolvedLocation).toBeDefined());
    await userEvent.setup().click(await trigger());
    await screen.findByRole('dialog', { name: m.invitations_invite_title() });

    await go('/next');

    await waitFor(async () => expect(await trigger()).toBeDisabled());
    expect(
      screen.getByRole('dialog', { name: m.invitations_invite_title() }),
    ).toBeVisible();
  });
});
