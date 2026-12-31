import { isInstant, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import {
  eventTimeBlockMapper,
  eventTimeBlockResponseSchema,
} from '@/modules/core/api/dtos/event-time-block.dto';
import { EventTimeBlock } from '@/modules/core/domain/entities/event-time-block';

describe('eventTimeBlockMapper', () => {
  describe('toResponse', () => {
    it('maps an event time block with a label', () => {
      const startTime = parseInstant({ value: '2026-05-15T10:00:00Z' });
      const endTime = parseInstant({ value: '2026-05-15T12:00:00Z' });
      const eventTimeBlock = new EventTimeBlock({
        props: {
          churchId: 'church-1',
          eventId: 'event-1',
          startTime,
          endTime,
          label: 'Morning Event time block',
        },
        id: 'event-time-block-1',
      });

      const response = eventTimeBlockMapper.toResponse(eventTimeBlock);

      expect(response).toEqual({
        id: 'event-time-block-1',
        churchId: 'church-1',
        eventId: 'event-1',
        startTime: startTime,
        endTime: endTime,
        label: 'Morning Event time block',
        isPublic: false,
        place: null,
        placeAddressId: null,
        status: 'active',
      });
      expect(() => eventTimeBlockResponseSchema.parse(response)).not.toThrow();
      expect(isInstant({ value: response.startTime })).toBe(true);
      expect(isInstant({ value: response.endTime })).toBe(true);
    });

    it('maps an event time block with no label', () => {
      const startTime = parseInstant({ value: '2026-05-15T10:00:00Z' });
      const endTime = parseInstant({ value: '2026-05-15T12:00:00Z' });
      const eventTimeBlock = new EventTimeBlock({
        props: {
          churchId: 'church-1',
          eventId: 'event-1',
          startTime,
          endTime,
        },
        id: 'event-time-block-2',
      });

      const response = eventTimeBlockMapper.toResponse(eventTimeBlock);

      expect(response).toEqual({
        id: 'event-time-block-2',
        churchId: 'church-1',
        eventId: 'event-1',
        startTime: startTime,
        endTime: endTime,
        label: undefined,
        isPublic: false,
        place: null,
        placeAddressId: null,
        status: 'active',
      });
    });
  });

  describe('listToResponse', () => {
    it('maps an empty list of event time blocks', () => {
      expect(eventTimeBlockMapper.listToResponse([])).toEqual({
        eventTimeBlocks: [],
      });
    });

    it('maps a non-empty list of event time blocks', () => {
      const startTime = parseInstant({ value: '2026-05-15T10:00:00Z' });
      const endTime = parseInstant({ value: '2026-05-15T12:00:00Z' });
      const eventTimeBlock = new EventTimeBlock({
        props: {
          churchId: 'church-1',
          eventId: 'event-1',
          startTime,
          endTime,
          label: 'Event time block A',
        },
        id: 'event-time-block-3',
      });

      const response = eventTimeBlockMapper.listToResponse([eventTimeBlock]);

      expect(response.eventTimeBlocks).toHaveLength(1);
      expect(response.eventTimeBlocks[0]).toEqual({
        id: 'event-time-block-3',
        churchId: 'church-1',
        eventId: 'event-1',
        startTime: startTime,
        endTime: endTime,
        label: 'Event time block A',
        isPublic: false,
        place: null,
        placeAddressId: null,
        status: 'active',
      });
    });
  });
});
