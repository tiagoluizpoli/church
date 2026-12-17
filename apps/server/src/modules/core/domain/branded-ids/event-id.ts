import type { BrandedId } from '@lunalabs/building-blocks';

export type EventId = BrandedId<'EventId'>;
export namespace EventId {
  export function from(raw: string): EventId {
    return raw as EventId;
  }
}
