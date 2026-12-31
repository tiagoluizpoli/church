import type { BrandedId } from '@lunalabs/building-blocks';

export type VolunteerTransferId = BrandedId<'VolunteerTransferId'>;
export namespace VolunteerTransferId {
  export function from(raw: string): VolunteerTransferId {
    return raw as VolunteerTransferId;
  }
}
