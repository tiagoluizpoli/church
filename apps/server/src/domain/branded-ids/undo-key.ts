import type { BrandedId } from '@church/building-blocks';

/** Groups the held outbox rows of one undoable action (UI: Desfazer). */
export type UndoKey = BrandedId<'UndoKey'>;
export namespace UndoKey {
  export function from(raw: string): UndoKey {
    return raw as UndoKey;
  }
}
