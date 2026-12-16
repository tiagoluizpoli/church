import { z } from 'zod';
import {
  AssignmentId,
  AvailabilityCheckId,
  ShiftId,
  SwapRequestId,
} from '../../domain/branded-ids';
import { idSchema } from './id.dto';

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
