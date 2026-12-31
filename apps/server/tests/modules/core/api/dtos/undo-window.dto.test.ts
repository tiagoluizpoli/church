import { describe, expect, it } from 'vitest';
import { undoWindowResponseSchema } from '@/modules/core/api/dtos/undo-window.dto';
import { UndoKey } from '@/modules/core/domain/branded-ids/undo-key';
import type { UndoWindow } from '@/modules/core/domain/contracts/application/undo-window';

const window = {
  undoKey: UndoKey.from('33333333-3333-4333-8333-333333333333'),
  endsAt: '2026-12-05T12:00:10.000Z',
} as UndoWindow;

describe('undoWindowResponseSchema', () => {
  it('answers an undoable action with its undo key and when its window ends', () => {
    expect(undoWindowResponseSchema.parse(window)).toEqual({
      undoKey: '33333333-3333-4333-8333-333333333333',
      endsAt: '2026-12-05T12:00:10.000Z',
    });
  });

  it.each([
    ['a key that is not a UUID', { ...window, undoKey: 'key-1' }],
    ['an end that is not an Instant', { ...window, endsAt: '2026-12-05' }],
    ['a missing end', { undoKey: window.undoKey }],
  ])('refuses %s', (_case, value) => {
    expect(undoWindowResponseSchema.safeParse(value).success).toBe(false);
  });
});
