import { Entity, type LooseProps } from '@lunalabs/building-blocks';
import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../branded-ids/church-id';
import type { MinistryId } from '../branded-ids/ministry-id';
import type { RoleId } from '../branded-ids/role-id';

export interface RoleProps {
  churchId: ChurchId;
  ministryId: MinistryId;
  name: string;
  /** Set once archived: hidden from new use, still resolved by history. */
  archivedAt?: Instant;
}

export interface RoleInput {
  props: LooseProps<RoleProps>;
  id?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export class Role extends Entity<RoleProps, RoleId> {
  constructor({ props, id, createdAt, updatedAt }: RoleInput) {
    super({
      props: props as RoleProps,
      id: id as RoleId,
      createdAt,
      updatedAt,
    });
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

  get archivedAt(): Instant | undefined {
    return this._props.archivedAt;
  }
}
