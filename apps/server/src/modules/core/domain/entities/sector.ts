import { Entity, type LooseProps } from '@lunalabs/building-blocks';
import type { ChurchId } from '../branded-ids/church-id';
import type { MinistryId } from '../branded-ids/ministry-id';
import type { SectorId } from '../branded-ids/sector-id';

export interface SectorProps {
  churchId: ChurchId;
  ministryId: MinistryId;
  name: string;
  /** Set once archived: hidden from new use, still resolvable for history. */
  archivedAt?: Date;
}

export interface SectorInput {
  props: LooseProps<SectorProps>;
  id?: string;
  createdAt?: Date;
}

export class Sector extends Entity<SectorProps, SectorId> {
  constructor({ props, id, createdAt }: SectorInput) {
    super({ props: props as SectorProps, id: id as SectorId, createdAt });
  }

  get churchId(): ChurchId {
    return this._props.churchId;
  }

  get ministryId(): MinistryId {
    return this._props.ministryId;
  }

  get name(): string {
    return this._props.name;
  }

  get archivedAt(): Date | undefined {
    return this._props.archivedAt;
  }
}
