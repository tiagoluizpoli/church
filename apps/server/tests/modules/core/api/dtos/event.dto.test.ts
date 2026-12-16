import { isInstant, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import {
  eventMapper,
  eventResponseSchema,
} from '@/modules/core/api/dtos/event.dto';
import { Event } from '@/modules/core/domain/entities/event';

const fullEventProps = {
  churchId: 'church-1',
  cycleId: 'cycle-1',
  sourceTemplateId: 'template-1',
  title: 'Sunday Service',
  description: 'Weekly gathering',
  location: 'Main Hall',
  start: parseInstant({ value: '2026-05-15T10:00:00Z' }),
  end: parseInstant({ value: '2026-05-15T12:00:00Z' }),
};

const minimalEventProps = {
  churchId: 'church-2',
  cycleId: 'cycle-2',
  title: 'Midweek Study',
  start: parseInstant({ value: '2026-05-16T10:00:00Z' }),
  end: parseInstant({ value: '2026-05-16T12:00:00Z' }),
};

describe('eventMapper.toResponse', () => {
  it('maps an event with all optional fields present', () => {
    const event = new Event({
      props: fullEventProps,
      id: 'event-1',
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-02T00:00:00Z'),
    });

    const response = eventMapper.toResponse(event);

    expect(response).toEqual({
      id: 'event-1',
      churchId: 'church-1',
      cycleId: 'cycle-1',
      sourceTemplateId: 'template-1',
      title: 'Sunday Service',
      description: 'Weekly gathering',
      location: 'Main Hall',
      start: '2026-05-15T10:00:00.000Z',
      end: '2026-05-15T12:00:00.000Z',
      status: 'draft',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    });

    expect(() => eventResponseSchema.parse(response)).not.toThrow();
    expect(isInstant({ value: response.start })).toBe(true);
    expect(isInstant({ value: response.end })).toBe(true);
    expect(isInstant({ value: response.createdAt })).toBe(true);
    expect(isInstant({ value: response.updatedAt })).toBe(true);
  });

  it('maps an event with all optional fields absent', () => {
    const event = new Event({
      props: minimalEventProps,
      id: 'event-2',
      createdAt: new Date('2026-01-03T00:00:00Z'),
      updatedAt: new Date('2026-01-03T00:00:00Z'),
    });

    const response = eventMapper.toResponse(event);

    expect(response).toEqual({
      id: 'event-2',
      churchId: 'church-2',
      cycleId: 'cycle-2',
      sourceTemplateId: undefined,
      title: 'Midweek Study',
      description: undefined,
      location: undefined,
      start: '2026-05-16T10:00:00.000Z',
      end: '2026-05-16T12:00:00.000Z',
      status: 'draft',
      createdAt: '2026-01-03T00:00:00.000Z',
      updatedAt: '2026-01-03T00:00:00.000Z',
    });
  });
});
