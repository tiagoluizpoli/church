import { user } from '@church/db';
import { eq } from 'drizzle-orm';
import { schedulingTestDb as db } from '@/tests/scheduling-reshape/setup';

/** An address outside the app, as anyone could write into `image` before `update-user` closed. */
export const FOREIGN_IMAGE = 'https://tracker.example/pixel.png';

/** A key shaped like the ones the upload writes, under this User's prefix. */
export function photoKeyOf(userId: string): string {
  return `public/users/${userId}/photo/0f8fad5b-d9cb-469f-a165-70867728950e.webp`;
}

/** Its public address in `InMemoryObjectStorage`. */
export function photoUrlOf(userId: string): string {
  return `https://storage.test/church/${photoKeyOf(userId)}`;
}

interface SetAccountImageInput {
  userId: string;
  image: string;
}

/** Writes the User's `image` as it is, past the upload's own checks. */
export async function setAccountImage({ userId, image }: SetAccountImageInput) {
  await db.update(user).set({ image }).where(eq(user.id, userId));
}
