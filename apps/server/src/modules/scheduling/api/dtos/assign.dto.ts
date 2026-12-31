import { instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import { ShiftRequirementId } from '../../domain/branded-ids/shift-requirement-id';
import type { ConflictIssue } from '../../domain/conflict/types';
import type {
  AssignmentProposalOutcomeView,
  AssignmentProposalView,
} from '../../domain/contracts/application/assignment-proposal-manager';
import type { EligibleVolunteerView } from '../../domain/contracts/application/schedule-builder-reader';
import type { ParticipationCompletionView } from '../../domain/contracts/application/schedule-read-model';
import {
  EMPTY_PROPOSAL_REASON_OPTIONS,
  VOLUNTEER_DECIDING_RULE_OPTIONS,
} from '../../domain/services/scheduling/assignment-proposal';
import { assignmentMapper, assignmentResponseSchema } from './assignment.dto';
import { idSchema } from '@/modules/core/api/dtos/id.dto';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { MINISTRY_ACCESS_LEVEL_OPTIONS } from '@/modules/core/domain/entities/ministry-membership';

interface AssignmentResultResponseInput {
  assignment: Parameters<typeof assignmentMapper.toResponse>[0];
  warnings: ConflictIssue[];
}

const assignmentWarningSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.enum(['UNAVAILABLE', 'DOUBLE_BOOKED']),
    details: z.string(),
    conflictingId: z.string().optional(),
  }),
  z.object({
    type: z.literal('WRAP_UP'),
    details: z.string(),
    /** The Ministry whose Wrap-up time the Volunteer is still in. */
    ministryName: z.string(),
    /** When that Wrap-up time ends. */
    until: instantSchema,
  }),
]);

export const eligibleVolunteerResponseSchema = z.object({
  volunteerId: z.string(),
  volunteerName: z.string(),
  answerState: z.enum(['available', 'unanswered', 'not_asked', 'unavailable']),
  conflict: z
    .object({
      assignmentId: z.string(),
      ministryName: z.string(),
      eventTitle: z.string(),
      startTime: instantSchema,
      endTime: instantSchema,
    })
    .nullable(),
  lastServedAt: instantSchema.optional(),
  qualifiedRoleIds: z.array(z.string()),
  ministryAccessLevel: z.enum(MINISTRY_ACCESS_LEVEL_OPTIONS),
});

export const eligibleVolunteerListResponseSchema = z.object({
  volunteers: z.array(eligibleVolunteerResponseSchema),
});

export const createParticipationAssignmentBodySchema = z
  .object({
    volunteerId: z.string(),
    shiftRequirementId: z.string(),
  })
  .strict();

export const createParticipationAssignmentResponseSchema = z.object({
  assignment: assignmentResponseSchema,
  warnings: z.array(assignmentWarningSchema),
});

export const participationCompletionResponseSchema = z.object({
  participationId: z.string(),
  peopleNeeded: z.number(),
  assignedCount: z.number(),
  completionPercent: z.number(),
});

export const moveAssignmentBodySchema = z
  .object({
    shiftRequirementId: z.string(),
  })
  .strict();

export const reassignAssignmentBodySchema = z.object({
  volunteerId: z.string(),
});

/**
 * A preview only: the additions are explicit (shiftRequirementId,
 * volunteerId) pairs so a later apply can submit exactly what was reviewed.
 */
export const assignmentProposalResponseSchema = z.object({
  additions: z.array(
    z.object({
      volunteerId: z.string(),
      volunteerName: z.string(),
      shiftRequirementId: z.string(),
      shiftId: z.string(),
      reason: z.object({
        eligibleShiftCount: z.number(),
        needCandidateCount: z.number(),
        decidedBy: z.enum(VOLUNTEER_DECIDING_RULE_OPTIONS),
      }),
    }),
  ),
  gaps: z.array(
    z.object({
      shiftRequirementId: z.string(),
      shiftId: z.string(),
      remaining: z.number(),
    }),
  ),
  excludedUnconfirmedCount: z.number(),
  emptyReason: z.enum(EMPTY_PROPOSAL_REASON_OPTIONS).nullable(),
  /** Send back unchanged with the same pairs to Apply (ADR 0013). */
  reviewToken: z.string(),
});

const reviewedPairSchema = z
  .object({
    shiftRequirementId: z.string(),
    volunteerId: z.string(),
  })
  .strict();

export const applyAssignmentProposalBodySchema = z
  .object({
    /** One per reviewed preview; resend it on every retry of that preview. */
    applicationKey: idSchema,
    reviewToken: z.string().min(1),
    additions: z.array(reviewedPairSchema).min(1),
    /** Reviewed pairs to leave out; never added or edited pairs. */
    excludedAdditions: z.array(reviewedPairSchema).default([]),
  })
  .strict();
type ApplyAssignmentProposalBody = z.infer<
  typeof applyAssignmentProposalBodySchema
>;
type ReviewedPairBody = z.infer<typeof reviewedPairSchema>;

function toReviewedAddition({
  shiftRequirementId,
  volunteerId,
}: ReviewedPairBody) {
  return {
    shiftRequirementId: ShiftRequirementId.from({ raw: shiftRequirementId }),
    volunteerId: VolunteerId.from(volunteerId),
  };
}

export const assignmentProposalOutcomeResponseSchema = z.object({
  applicationKey: z.string(),
  appliedAt: instantSchema,
  /** True when a retry recovered an already committed Apply. */
  replayed: z.boolean(),
  additions: z.array(
    z.object({
      assignmentId: z.string(),
      shiftRequirementId: z.string(),
      volunteerId: z.string(),
    }),
  ),
});

export const assignMapper = {
  /** The reviewed pairs as the manager reads them, with branded ids. */
  reviewedAdditionsFromBody({
    additions,
    excludedAdditions,
  }: ApplyAssignmentProposalBody) {
    return {
      additions: additions.map(toReviewedAddition),
      excludedAdditions: excludedAdditions.map(toReviewedAddition),
    };
  },

  proposalToResponse(proposal: AssignmentProposalView) {
    return {
      additions: proposal.additions.map((addition) => ({
        volunteerId: addition.volunteerId as string,
        volunteerName: addition.volunteerName,
        shiftRequirementId: addition.shiftRequirementId as string,
        shiftId: addition.shiftId as string,
        reason: addition.reason,
      })),
      gaps: proposal.gaps.map((gap) => ({
        shiftRequirementId: gap.shiftRequirementId as string,
        shiftId: gap.shiftId as string,
        remaining: gap.remaining,
      })),
      excludedUnconfirmedCount: proposal.excludedUnconfirmedCount,
      emptyReason: proposal.emptyReason,
      reviewToken: proposal.reviewToken,
    };
  },
  proposalOutcomeToResponse(outcome: AssignmentProposalOutcomeView) {
    return {
      applicationKey: outcome.applicationKey,
      appliedAt: outcome.appliedAt,
      replayed: outcome.replayed,
      additions: outcome.additions.map((addition) => ({
        assignmentId: addition.assignmentId as string,
        shiftRequirementId: addition.shiftRequirementId as string,
        volunteerId: addition.volunteerId as string,
      })),
    };
  },
  eligibleVolunteerToResponse(volunteer: EligibleVolunteerView) {
    return {
      volunteerId: volunteer.volunteerId as string,
      volunteerName: volunteer.volunteerName,
      answerState: volunteer.answerState,
      conflict: volunteer.conflict,
      lastServedAt: volunteer.lastServedAt,
      qualifiedRoleIds: volunteer.qualifiedRoleIds,
      ministryAccessLevel: volunteer.ministryAccessLevel,
    };
  },
  eligibleVolunteerListToResponse(volunteers: EligibleVolunteerView[]) {
    return {
      volunteers: volunteers.map((volunteer) =>
        this.eligibleVolunteerToResponse(volunteer),
      ),
    };
  },
  assignmentResultToResponse(result: AssignmentResultResponseInput) {
    return {
      assignment: assignmentMapper.toResponse(result.assignment),
      warnings: result.warnings,
    };
  },
  completionToResponse(completion: ParticipationCompletionView) {
    return {
      participationId: completion.participationId as string,
      peopleNeeded: completion.peopleNeeded,
      assignedCount: completion.assignedCount,
      completionPercent: completion.completionPercent,
    };
  },
};
