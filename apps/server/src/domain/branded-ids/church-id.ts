import type { BrandedId } from '@lunalabs/building-blocks';

export type ChurchId = BrandedId<'ChurchId'>;
export namespace ChurchId {
  export function from(raw: string): ChurchId {
    return raw as ChurchId;
  }
}
