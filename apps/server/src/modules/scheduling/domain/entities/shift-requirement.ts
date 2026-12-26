import { Entity, type LooseProps } from '@lunalabs/building-blocks';
import { now, toDate } from '@lunalabs/time';
import type { MinistryParticipationId } from '../branded-ids/ministry-participation-id';
import type { ShiftId } from '../branded-ids/shift-id';
import type { ShiftRequirementId } from '../branded-ids/shift-requirement-id';
import { InvalidRequiredCountError } from '../errors/invalid-required-count';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { SectorId } from '@/modules/core/domain/branded-ids/sector-id';

export type { ShiftRequirementId } from '../branded-ids/shift-requirement-id';

export interface ShiftRequirementProps {
  churchId: ChurchId;
  eventTimeBlockId: EventTimeBlockId;
  participationId?: MinistryParticipationId;
  shiftId?: ShiftId;
  roleId: RoleId;
  sectorId: SectorId;
  /** Read-side label of `sectorId`, filled when the read joins the Sector. */
  sectorName: string;
  peopleNeeded: number;
  notes?: string;
}

export interface ShiftRequirementInput {
  props: LooseProps<ShiftRequirementProps>;
  id?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export class ShiftRequirement extends Entity<
  ShiftRequirementProps,
  ShiftRequirementId
> {
  constructor({ props, id, createdAt, updatedAt }: ShiftRequirementInput) {
    if (props.peopleNeeded < 1) {
      throw new InvalidRequiredCountError();
    }
    super({
      props: props as ShiftRequirementProps,
      id: id as ShiftRequirementId,
      createdAt,
      updatedAt,
    });
  }

  get churchId(): ChurchId {
    return this._props.churchId;
  }

  get eventTimeBlockId(): EventTimeBlockId {
    return this._props.eventTimeBlockId;
  }

  get participationId(): MinistryParticipationId | undefined {
    return this._props.participationId;
  }

  get shiftId(): ShiftId | undefined {
    return this._props.shiftId;
  }

  get roleId(): RoleId {
    return this._props.roleId;
  }

  get sectorId(): SectorId {
    return this._props.sectorId;
  }

  get sectorName(): string {
    return this._props.sectorName;
  }

  get peopleNeeded(): number {
    return this._props.peopleNeeded;
  }

  get notes(): string | undefined {
    return this._props.notes;
  }

  public updateCount(count: number): void {
    if (count < 1) {
      throw new InvalidRequiredCountError();
    }
    this._props.peopleNeeded = count;
    this._updatedAt = toDate({ instant: now() });
  }
}
