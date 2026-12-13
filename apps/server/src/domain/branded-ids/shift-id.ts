import type { BrandedId } from '@lunalabs/building-blocks';

export type ShiftId = BrandedId<'ShiftId'>;
export namespace ShiftId {
  export function from(raw: string): ShiftId {
    return raw as ShiftId;
  }
}
