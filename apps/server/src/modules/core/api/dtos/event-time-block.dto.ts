import { instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import type { EventTimeBlock } from '../../domain/entities/event-time-block';
import { cycleIdSchema, eventIdSchema, eventTimeBlockIdSchema } from './id.dto';

/** Path params of a route on one EventTimeBlock of a planning Event. */
export const cycleEventTimeBlockParamsSchema = z.object({
  cycleId: cycleIdSchema,
  eventId: eventIdSchema,
  eventTimeBlockId: eventTimeBlockIdSchema,
});

export const createEventTimeBlockBodySchema = z.object({
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
  label: z.string().optional(),
});

export const updateEventTimeBlockBodySchema = z.object({
  startTime: z.string().datetime().optional(),
  endTime: z.string().datetime().optional(),
  label: z.string().optional(),
});

export const eventTimeBlockResponseSchema = z.object({
  id: z.string(),
  churchId: z.string(),
  eventId: z.string(),
  startTime: instantSchema,
  endTime: instantSchema,
  label: z.string().optional(),
  isPublic: z.boolean(),
  /** Free text; null when the place is a Church Address or nothing. */
  place: z.string().nullable(),
  placeAddressId: z.string().nullable(),
  status: z.enum(['active', 'cancelled']),
});
export type EventTimeBlockResponse = z.infer<
  typeof eventTimeBlockResponseSchema
>;

function eventTimeBlockToResponse(s: EventTimeBlock): EventTimeBlockResponse {
  return {
    id: s.id as string,
    churchId: s.churchId as string,
    eventId: s.eventId as string,
    startTime: s.startTime,
    endTime: s.endTime,
    label: s.label,
    isPublic: s.isPublic,
    place: s.place ?? null,
    placeAddressId: s.placeAddressId ?? null,
    status: s.status,
  };
}

export const eventTimeBlockMapper = {
  toResponse: eventTimeBlockToResponse,
  listToResponse(eventTimeBlocks: EventTimeBlock[]) {
    return { eventTimeBlocks: eventTimeBlocks.map(eventTimeBlockToResponse) };
  },
};
