import type { BrandedId } from '@church/building-blocks';

export type UsualSetupId = BrandedId<'UsualSetupId'>;
export namespace UsualSetupId {
  export function from(raw: string): UsualSetupId {
    return raw as UsualSetupId;
  }
}
