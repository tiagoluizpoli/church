import type { BrandedId } from '@lunalabs/building-blocks';

export type ParticipationEventTimeBlockInclusionId =
  BrandedId<'ParticipationEventTimeBlockInclusionId'>;
export namespace ParticipationEventTimeBlockInclusionId {
  export function from(raw: string): ParticipationEventTimeBlockInclusionId {
    return raw as ParticipationEventTimeBlockInclusionId;
  }
}
