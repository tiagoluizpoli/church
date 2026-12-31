import type { BrandedId } from '@lunalabs/building-blocks';

export type UsualSetupId = BrandedId<'UsualSetupId'>;
export namespace UsualSetupId {
  export function from(raw: string): UsualSetupId {
    return raw as UsualSetupId;
  }
}
