import type { BrandedId } from '@church/building-blocks';

export type EventTimeBlockId = BrandedId<'EventTimeBlockId'>;
export namespace EventTimeBlockId {
  export function from(raw: string): EventTimeBlockId {
    return raw as EventTimeBlockId;
  }
}
