import { z } from 'zod';

/** The caller's own Account photo by its address; null without one. */
export const accountPhotoResponseSchema = z.object({
  photoUrl: z.string().nullable(),
});

/** One photo file, PNG, JPEG or WebP by its bytes, at most 5 MB. */
export const uploadAccountPhotoBodySchema = z.object({ file: z.file() });
