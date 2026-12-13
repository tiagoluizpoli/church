import type { BrandedId } from '@church/building-blocks';

export type SwapRequestId = BrandedId<'SwapRequestId'>;
export namespace SwapRequestId {
  export function from(raw: string): SwapRequestId {
    return raw as SwapRequestId;
  }
}
