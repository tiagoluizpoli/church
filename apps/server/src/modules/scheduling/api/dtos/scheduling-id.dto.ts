import { z } from 'zod';
import { AssignmentId } from '../../domain/branded-ids/assignment-id';
import { AvailabilityCheckId } from '../../domain/branded-ids/availability-check-id';
import { ShiftId } from '../../domain/branded-ids/shift-id';
import { SwapRequestId } from '../../domain/branded-ids/swap-request-id';
import { idSchema } from '@/modules/core/api/dtos/id.dto';

/* Scheduling's path and query ids: the shared UUID rule, then the branded id. */
export const assignmentIdSchema = idSchema.transform(AssignmentId.from);
export const availabilityCheckIdSchema = idSchema.transform(
  AvailabilityCheckId.from,
);
export const shiftIdSchema = idSchema.transform(ShiftId.from);
export const swapRequestIdSchema = idSchema.transform(SwapRequestId.from);

/** Every route under `.../assignments/:assignmentId`. */
export const assignmentParamsSchema = z.object({
  assignmentId: assignmentIdSchema,
});
