import type { GetPublicChurchProfile200 } from '@/infrastructure/api/churchAPI.schemas';

export type ContactGroup = GetPublicChurchProfile200['contactGroups'][number];

export type Contact = ContactGroup['contacts'][number];

export interface ContactTargetInput {
  contact: Contact;
}

export interface PublicContactsSectionProps {
  contactGroups: GetPublicChurchProfile200['contactGroups'];
}
