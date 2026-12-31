import { isInstant, parseCalendarDay, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { volunteerSchedulingMapper } from '@/modules/scheduling/api/dtos/volunteer-scheduling.dto';
import { Assignment } from '@/modules/scheduling/domain/entities/assignment';

describe('volunteerSchedulingMapper', () => {
  describe('assignmentToResponse', () => {
    it('maps a single assignment', () => {
      const assignment = new Assignment({
        props: {
          churchId: 'c1',
          eventTimeBlockId: 's1',
          volunteerId: 'v1',
          roleId: 'r1',
          shiftRequirementId: '00000000-0000-4000-8000-000000000021' as never,
        },
        id: 'a1',
      });

      const response =
        volunteerSchedulingMapper.assignmentToResponse(assignment);

      expect(response.id).toBe('a1');
      expect(response.status).toBe('draft');
    });
  });

  describe('ministryScheduleToResponse', () => {
    it('passes through a ministry schedule', () => {
      const schedule = {
        ministryId: 'm1',
        ministryName: 'Worship',
        cycleId: 'c1',
        cycleName: 'October',
        published: true,
        events: [],
        counts: { yourShifts: 0, events: 0, openPlaces: 0, people: 0 },
        options: { dates: [], sectors: [] },
      };

      const response =
        volunteerSchedulingMapper.ministryScheduleToResponse(schedule);

      expect(response).toEqual(schedule);
    });

    it('parses a non-empty schedule, branding each event and preserving its rows', () => {
      const schedule = {
        ministryId: 'm1',
        ministryName: 'Worship',
        cycleId: 'c1',
        cycleName: 'October',
        published: true,
        counts: { yourShifts: 0, events: 1, openPlaces: 0, people: 0 },
        options: { dates: [], sectors: [] },
        events: [
          {
            eventId: 'event-1',
            title: 'Sunday Service',
            start: '2026-05-15T09:00:00.000Z',
            end: '2026-05-15T11:00:00.000Z',
            cancelled: false,
            assignmentCount: 1,
            rows: [
              {
                shiftId: 'shift-1',
                sectorId: 'sector-1',
                shiftLabel: 'Worship Set',
                shiftStart: '2026-05-15T09:00:00.000Z',
                shiftEnd: '2026-05-15T10:00:00.000Z',
                sectorName: 'Sanctuary',
                roleName: 'Vocalist',
                cancelled: false,
                isYou: false,
              },
            ],
          },
        ],
      };

      const response =
        volunteerSchedulingMapper.ministryScheduleToResponse(schedule);

      const event = response.events[0];
      if (!event) throw new Error('expected a mapped event');
      expect(isInstant({ value: event.start })).toBe(true);
      expect(isInstant({ value: event.end })).toBe(true);
      expect(event.rows).toEqual(schedule.events[0]?.rows);
    });
  });

  describe('availabilityCheckListToResponse', () => {
    it('maps summaries with confirmedAt present', () => {
      const confirmedAt = parseInstant({ value: '2026-01-10T00:00:00.000Z' });

      const response =
        volunteerSchedulingMapper.availabilityCheckListToResponse([
          {
            answerBy: null,
            id: 'chk1',
            cycleId: 'pc1',
            cycleName: 'Spring 2026',
            ministryId: 'm1',
            ministryName: 'Worship',
            state: 'confirmed',
            confirmedAt,
            totalShiftCount: 5,
            unavailableShiftCount: 1,
            openShiftCount: 0,
          },
        ]);

      expect(response.checks[0]?.confirmedAt).toBe(confirmedAt);
      expect(response.checks[0]?.state).toBe('confirmed');
    });

    it('maps summaries with confirmedAt absent', () => {
      const response =
        volunteerSchedulingMapper.availabilityCheckListToResponse([
          {
            answerBy: null,
            id: 'chk2',
            cycleId: 'pc1',
            cycleName: 'Spring 2026',
            ministryId: 'm1',
            ministryName: 'Worship',
            state: 'pending',
            totalShiftCount: 3,
            unavailableShiftCount: 0,
            openShiftCount: 0,
          },
        ]);

      expect(response.checks[0]?.confirmedAt).toBeUndefined();
    });

    it('maps an empty list of summaries', () => {
      const response =
        volunteerSchedulingMapper.availabilityCheckListToResponse([]);

      expect(response).toEqual({ checks: [] });
    });
  });

  describe('availabilityCheckDetailToResponse', () => {
    it('maps a detail with confirmedAt present and day shifts non-empty (label present and absent)', () => {
      const confirmedAt = parseInstant({ value: '2026-01-10T00:00:00.000Z' });
      const startTime = parseInstant({ value: '2026-01-11T09:00:00.000Z' });
      const endTime = parseInstant({ value: '2026-01-11T11:00:00.000Z' });

      const response =
        volunteerSchedulingMapper.availabilityCheckDetailToResponse({
          answerBy: null,
          readOnly: false,
          id: 'chk1',
          cycleId: 'pc1',
          cycleName: 'Spring 2026',
          ministryId: 'm1',
          ministryName: 'Worship',
          state: 'confirmed',
          confirmedAt,
          days: [
            {
              date: parseCalendarDay({ value: '2026-01-11' }),
              state: 'open',
              shifts: [
                {
                  shiftId: 'sh1',
                  eventId: 'e1',
                  eventTitle: 'Sunday Service',
                  startTime,
                  endTime,
                  label: 'Morning',
                  available: true,
                  published: false,
                  assigned: false,
                  answerable: true,
                },
                {
                  shiftId: 'sh2',
                  eventId: 'e2',
                  eventTitle: 'Evening Service',
                  startTime,
                  endTime,
                  available: false,
                  published: false,
                  assigned: false,
                  answerable: true,
                },
              ],
            },
          ],
          counts: { openDays: 1, pastDays: 0, publishedDays: 0, openShifts: 2 },
        });

      expect(response.confirmedAt).toBe(confirmedAt);
      expect(response.days).toHaveLength(1);
      expect(response.days[0]?.date).toBe('2026-01-11');
      expect(response.days[0]?.state).toBe('open');
      const shifts = response.days[0]?.shifts;
      expect(shifts).toHaveLength(2);
      expect(shifts?.[0]?.label).toBe('Morning');
      expect(shifts?.[1]?.label).toBeUndefined();
      expect(shifts?.[0]?.startTime).toBe(startTime);
      expect(shifts?.[0]?.answerable).toBe(true);
      expect(response.counts).toEqual({
        openDays: 1,
        pastDays: 0,
        publishedDays: 0,
        openShifts: 2,
      });
    });

    it('maps a detail with confirmedAt absent and days empty', () => {
      const response =
        volunteerSchedulingMapper.availabilityCheckDetailToResponse({
          answerBy: null,
          readOnly: false,
          id: 'chk2',
          cycleId: 'pc1',
          cycleName: 'Spring 2026',
          ministryId: 'm1',
          ministryName: 'Worship',
          state: 'pending',
          days: [],
          counts: { openDays: 0, pastDays: 0, publishedDays: 0, openShifts: 0 },
        });

      expect(response.confirmedAt).toBeUndefined();
      expect(response.days).toEqual([]);
    });
  });
});
