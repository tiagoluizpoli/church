import type { BrandedId } from '@church/building-blocks';

export type AssignmentId = BrandedId<'AssignmentId'>;
export namespace AssignmentId {
  export function from(raw: string): AssignmentId {
    return raw as AssignmentId;
  }
}
