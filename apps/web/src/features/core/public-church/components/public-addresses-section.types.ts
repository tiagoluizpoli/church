import type { GetPublicChurchProfile200AddressesItem } from '@/infrastructure/api/churchAPI.schemas';

export type PublicAddress = GetPublicChurchProfile200AddressesItem;

export interface PublicAddressesSectionProps {
  /** The public addresses, Main first. */
  addresses: PublicAddress[];
  /** Without a key there is no map; the addresses and links still show. */
  mapsEmbedKey: string | undefined;
}

export interface MapSrcInput {
  address: PublicAddress;
  key: string;
}
