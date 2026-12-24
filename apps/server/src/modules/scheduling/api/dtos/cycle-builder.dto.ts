import { z } from 'zod';
import type { CycleBuilderView } from '../../domain/contracts/application/schedule-builder-reader';
import type { PublishCycleView } from '../../domain/contracts/application/schedule-publisher';
import { assignMapper, eligibleVolunteerResponseSchema } from './assign.dto';
import { assignmentMapper, assignmentResponseSchema } from './assignment.dto';
import {
  participationMapper,
  participationResponseSchema,
  shiftRequirementResponseSchema,
  shiftResponseSchema,
  staffedEventTimeBlockResponseSchema,
} from './participation.dto';
import {
  eventMapper,
  eventResponseSchema,
} from '@/modules/core/api/dtos/event.dto';

// Cycle builder read (R1) — composes existing atomic schemas; no new leaf shapes.
// Nesting: cycle -> events -> event time blocks -> shifts.

/**
 * Who a Shift could take, with only the facts that depend on that Shift. The
 * Volunteer's own facts sit once in the board's `volunteers` table: sent per
 * Shift they made up most of the payload.
 */
export const cycleBuilderShiftEligibilitySchema =
  eligibleVolunteerResponseSchema.pick({
    volunteerId: true,
    answerState: true,
    conflict: true,
    lastServedAt: true,
  });

/** Each Volunteer some Shift on the board lists, once. */
export const cycleBuilderVolunteerSchema = eligibleVolunteerResponseSchema
  .pick({
    volunteerId: true,
    volunteerName: true,
    qualifiedRoleIds: true,
    ministryAccessLevel: true,
  })
  // The board alone shows a face: the other eligibility reads gain nothing.
  .extend({ photoUrl: z.string().nullable() });
export type CycleBuilderVolunteerResponse = z.infer<
  typeof cycleBuilderVolunteerSchema
>;

export const cycleBuilderShiftViewSchema = z.object({
  shift: shiftResponseSchema,
  requirements: z.array(shiftRequirementResponseSchema),
  assignments: z.array(
    assignmentResponseSchema.extend({ lateMark: z.boolean() }),
  ), // [] when none
  eligibleVolunteers: z.array(cycleBuilderShiftEligibilitySchema),
});
export type CycleBuilderShiftViewResponse = z.infer<
  typeof cycleBuilderShiftViewSchema
>;

export const cycleBuilderEventTimeBlockViewSchema = z.object({
  eventTimeBlock: staffedEventTimeBlockResponseSchema,
  included: z.boolean(),
  /** The block or its Event was cancelled. */
  cancelled: z.boolean(),
  shifts: z.array(cycleBuilderShiftViewSchema),
});
export type CycleBuilderEventTimeBlockViewResponse = z.infer<
  typeof cycleBuilderEventTimeBlockViewSchema
>;

export const cycleBuilderEventViewSchema = z.object({
  participation: participationResponseSchema, // carries state (assign/published)
  event: eventResponseSchema,
  eventTimeBlocks: z.array(cycleBuilderEventTimeBlockViewSchema),
});
export type CycleBuilderEventViewResponse = z.infer<
  typeof cycleBuilderEventViewSchema
>;

export const cycleBuilderResponseSchema = z.object({
  affectedVolunteerCount: z.number(),
  cycle: z.object({
    id: z.string(),
    name: z.string(),
    startDate: z.string().date(),
    endDate: z.string().date(),
  }),
  events: z.array(cycleBuilderEventViewSchema),
  /** In the order the Shifts first list them. */
  volunteers: z.array(cycleBuilderVolunteerSchema),
  roles: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
    }),
  ),
});
export type CycleBuilderResponse = z.infer<typeof cycleBuilderResponseSchema>;

// Batched cycle publish (R7).

export const publishCycleBodySchema = z.object({
  confirmBelowFull: z.boolean().optional(),
});

export const publishCycleParticipationOutcomeSchema = z.object({
  participationId: z.string(),
  state: z.enum([
    'preparing',
    'availability_requested',
    'assigning',
    'published',
  ]),
  peopleNeeded: z.number(),
  assignedCount: z.number(),
});
export type PublishCycleParticipationOutcomeResponse = z.infer<
  typeof publishCycleParticipationOutcomeSchema
>;

export const publishCycleResponseSchema = z.object({
  published: z.boolean(),
  belowFull: z.boolean(),
  participations: z.array(publishCycleParticipationOutcomeSchema),
  gapCount: z
    .number()
    .optional()
    .describe('Set only on a below-full refusal: the places still to fill.'),
});
export type PublishCycleResponse = z.infer<typeof publishCycleResponseSchema>;

export const publishCycleMapper = {
  toResponse(view: PublishCycleView): PublishCycleResponse {
    return {
      published: view.published,
      belowFull: view.belowFull,
      gapCount: view.gapCount,
      participations: view.participations.map((participation) => ({
        participationId: participation.participationId as string,
        state: participation.state,
        peopleNeeded: participation.peopleNeeded,
        assignedCount: participation.assignedCount,
      })),
    };
  },
};

export const cycleBuilderMapper = {
  toResponse(view: CycleBuilderView): CycleBuilderResponse {
    const volunteers = new Map<string, CycleBuilderVolunteerResponse>();
    return {
      affectedVolunteerCount: view.affectedVolunteerCount,
      cycle: {
        id: view.cycle.id as string,
        name: view.cycle.name,
        startDate: view.cycle.startDate,
        endDate: view.cycle.endDate,
      },
      events: view.events.map((eventView) => ({
        participation: participationMapper.toResponse(eventView.participation),
        event: eventMapper.toResponse(eventView.event),
        eventTimeBlocks: eventView.eventTimeBlocks.map(
          (eventTimeBlockView) => ({
            eventTimeBlock:
              participationMapper.staffedEventTimeBlockToResponse(
                eventTimeBlockView,
              ),
            included: eventTimeBlockView.included,
            cancelled: eventTimeBlockView.cancelled,
            shifts: eventTimeBlockView.shifts.map((shiftView) => ({
              shift: participationMapper.shiftToResponse(shiftView.shift),
              requirements: shiftView.requirements.map((requirement) =>
                participationMapper.requirementToResponse(
                  requirement.requirement,
                ),
              ),
              assignments: shiftView.assignments.map((assignment) => ({
                ...assignmentMapper.toResponse(assignment.assignment),
                lateMark: assignment.lateMark,
              })),
              eligibleVolunteers: shiftView.eligibleVolunteers.map(
                (volunteer) => {
                  const {
                    volunteerId,
                    volunteerName,
                    qualifiedRoleIds,
                    ministryAccessLevel,
                    answerState,
                    conflict,
                    lastServedAt,
                  } = assignMapper.eligibleVolunteerToResponse(volunteer);
                  const photoUrl =
                    view.photoUrls.get(volunteer.volunteerId) ?? null;
                  if (!volunteers.has(volunteerId))
                    volunteers.set(volunteerId, {
                      volunteerId,
                      volunteerName,
                      qualifiedRoleIds,
                      ministryAccessLevel,
                      photoUrl,
                    });
                  return { volunteerId, answerState, conflict, lastServedAt };
                },
              ),
            })),
          }),
        ),
      })),
      volunteers: [...volunteers.values()],
      roles: view.roles.map((role) => ({
        id: role.id as string,
        name: role.name,
      })),
    };
  },
};
