import type { BrandedId } from '@church/building-blocks';

export type CycleId = BrandedId<'CycleId'>;
export namespace CycleId {
  export function from(raw: string): CycleId {
    return raw as CycleId;
  }
}
