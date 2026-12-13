import type { BrandedId } from '@lunalabs/building-blocks';

export type MinistryInvitationId = BrandedId<'MinistryInvitationId'>;
export namespace MinistryInvitationId {
  export function from(raw: string): MinistryInvitationId {
    return raw as MinistryInvitationId;
  }
}
