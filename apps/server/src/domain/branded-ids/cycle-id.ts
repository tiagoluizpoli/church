import type { BrandedId } from '@lunalabs/building-blocks';

export type CycleId = BrandedId<'CycleId'>;
export namespace CycleId {
  export function from(raw: string): CycleId {
    return raw as CycleId;
  }
}
