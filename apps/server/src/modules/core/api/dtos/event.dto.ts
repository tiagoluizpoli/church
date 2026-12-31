import { fromDate, instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import type { Event } from '../../domain/entities/event';

export const eventResponseSchema = z.object({
  id: z.string(),
  churchId: z.string(),
  cycleId: z.string(),
  sourceTemplateId: z.string().optional(),
  title: z.string(),
  description: z.string().optional(),
  location: z.string().optional(),
  start: instantSchema,
  end: instantSchema,
  status: z.enum(['draft', 'scheduled', 'cancelled', 'past']),
  createdAt: instantSchema,
  updatedAt: instantSchema,
});
export type EventResponse = z.infer<typeof eventResponseSchema>;

function eventToResponse(ev: Event): EventResponse {
  return {
    id: ev.id as string,
    churchId: ev.churchId as string,
    cycleId: ev.cycleId as string,
    sourceTemplateId: ev.sourceTemplateId as string | undefined,
    title: ev.title,
    description: ev.description,
    location: ev.location,
    start: ev.start,
    end: ev.end,
    status: ev.status,
    createdAt: fromDate({ date: ev.createdAt }),
    updatedAt: fromDate({ date: ev.updatedAt }),
  };
}

export const eventMapper = {
  toResponse: eventToResponse,
};
