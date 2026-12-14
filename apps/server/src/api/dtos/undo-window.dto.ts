import { instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import { idSchema } from './id.dto';

/**
 * What every undoable action answers with (the domain's `UndoWindow`): the
 * key its feature's undo endpoint takes back and when the window ends. The
 * web's undo toast lasts until `endsAt` and counts the seconds from it, so
 * no client hardcodes the length. Compose it into the action's response.
 */
export const undoWindowResponseSchema = z.object({
  undoKey: idSchema,
  endsAt: instantSchema,
});

export type UndoWindowResponse = z.infer<typeof undoWindowResponseSchema>;
