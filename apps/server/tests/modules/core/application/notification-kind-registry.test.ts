import { describe, expect, it, vi } from 'vitest';
import { NotificationKindRegistry } from '@/modules/core/application/notification-kind-registry';
import type { NotificationKindHandler } from '@/modules/core/domain/contracts/application/notification-kind-registry';
import { Notification } from '@/modules/core/domain/entities/notification';
import type { NotificationRequestKind } from '@/modules/core/domain/notification-kinds';

const owner = { userId: 'user', churchId: 'church' };

function notice(id: string, kind: string, title = 'Vigil') {
  return new Notification({
    props: { kind, data: { title } } as never,
    id,
  });
}

function handler(
  kind: NotificationRequestKind,
  rewordInbox?: NotificationKindHandler<typeof owner>['rewordInbox'],
): NotificationKindHandler<typeof owner> {
  return {
    kind,
    dataSchema: {} as never,
    factsSchema: {} as never,
    loadFacts: vi.fn(),
    email: vi.fn(),
    ...(rewordInbox ? { rewordInbox } : {}),
  };
}

const blanked = async ({ notices }: { notices: Notification[] }) =>
  notices.map((item) => notice(item.id, item.payload.kind, ''));

describe('NotificationKindRegistry.rewordInboxPage', () => {
  it('rewords each kind with its own hook, keeping the page order', async () => {
    const changed = vi.fn(blanked);
    const registry = new NotificationKindRegistry({
      notificationKinds: [
        handler('event_changed', changed),
        handler('schedule_published'),
      ],
      emailMessageKinds: [],
    });
    const page = [
      notice('a', 'event_changed'),
      notice('b', 'schedule_published'),
      notice('c', 'event_changed'),
    ];

    const reworded = await registry.rewordInboxPage({ owner, notices: page });

    expect(reworded.map((item) => [item.id, item.payload.data])).toEqual([
      ['a', { title: '' }],
      ['b', { title: 'Vigil' }],
      ['c', { title: '' }],
    ]);
    expect(changed).toHaveBeenCalledOnce();
    expect(changed).toHaveBeenCalledWith({
      owner,
      notices: [page[0], page[2]],
    });
  });

  it('skips a hook whose kind is not on the page', async () => {
    const cancelled = vi.fn(blanked);
    const registry = new NotificationKindRegistry({
      notificationKinds: [handler('event_cancelled', cancelled)],
      emailMessageKinds: [],
    });
    const page = [notice('a', 'schedule_published')];

    expect(await registry.rewordInboxPage({ owner, notices: page })).toEqual(
      page,
    );
    expect(cancelled).not.toHaveBeenCalled();
  });
});

describe('NotificationKindRegistry.listNeedingAction', () => {
  it('asks each kind once about its own notices; one with no answer asks nothing', async () => {
    const needsAction = vi.fn(async () => [true, false]);
    const registry = new NotificationKindRegistry({
      notificationKinds: [
        { ...handler('swap_request'), needsAction },
        handler('schedule_published'),
      ],
      emailMessageKinds: [],
    });
    const page = [
      notice('a', 'swap_request'),
      notice('b', 'schedule_published'),
      notice('c', 'swap_request'),
    ];

    expect(await registry.listNeedingAction({ owner, notices: page })).toEqual(
      new Set(['a']),
    );
    expect(needsAction).toHaveBeenCalledExactlyOnceWith({
      owner,
      notices: [page[0], page[2]],
    });
  });
});
