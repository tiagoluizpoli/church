import type { BrandedId } from '@church/building-blocks';

export type VolunteerId = BrandedId<'VolunteerId'>;
export namespace VolunteerId {
  export function from(raw: string): VolunteerId {
    return raw as VolunteerId;
  }
}
