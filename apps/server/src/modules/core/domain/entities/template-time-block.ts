import { Entity, type LooseProps } from '@lunalabs/building-blocks';
import type { TimeOfDay } from '@lunalabs/time';
import type { ChurchId } from '../branded-ids/church-id';
import type { EventTemplateId } from '../branded-ids/event-template-id';
import type { TemplateTimeBlockId } from '../branded-ids/template-time-block-id';
import { InvalidTimeRangeError } from '../errors/invalid-time-range';

export interface TemplateTimeBlockProps {
  churchId: ChurchId;
  templateId: EventTemplateId;
  label: string;
  startTime: TimeOfDay;
  endTime: TimeOfDay;
  order: number;
  /** Defaults to private. */
  isPublic?: boolean;
  /** Trimmed free text; absent when empty. */
  place?: string;
  /** A Church Address as the place; exclusive with `place`. */
  placeAddressId?: string;
}

export interface TemplateTimeBlockInput {
  props: LooseProps<TemplateTimeBlockProps>;
  id?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export class TemplateTimeBlock extends Entity<
  TemplateTimeBlockProps,
  TemplateTimeBlockId
> {
  constructor({ props, id, createdAt, updatedAt }: TemplateTimeBlockInput) {
    // An end before its start crosses midnight onto the next CalendarDay
    // (ADR-0003); only a zero-length block is invalid.
    if (props.startTime === props.endTime) {
      throw new InvalidTimeRangeError('Start time must not equal end time');
    }

    super({
      props: props as TemplateTimeBlockProps,
      id: id as TemplateTimeBlockId,
      createdAt,
      updatedAt,
    });
  }

  get churchId(): ChurchId {
    return this._props.churchId;
  }

  get templateId(): EventTemplateId {
    return this._props.templateId;
  }

  get label(): string {
    return this._props.label;
  }

  get startTime(): TimeOfDay {
    return this._props.startTime;
  }

  get endTime(): TimeOfDay {
    return this._props.endTime;
  }

  get order(): number {
    return this._props.order;
  }

  get isPublic(): boolean {
    return this._props.isPublic ?? false;
  }

  get place(): string | undefined {
    return this._props.place;
  }

  get placeAddressId(): string | undefined {
    return this._props.placeAddressId;
  }
}
