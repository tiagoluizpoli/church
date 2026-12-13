import type { BrandedId } from '@church/building-blocks';

export type AvailabilityCheckId = BrandedId<'AvailabilityCheckId'>;
export namespace AvailabilityCheckId {
  export function from(raw: string): AvailabilityCheckId {
    return raw as AvailabilityCheckId;
  }
}
