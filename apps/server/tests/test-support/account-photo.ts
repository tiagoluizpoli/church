import { randomUUID } from 'node:crypto';
import { user } from '@church/db';
import { env } from '@church/env/server';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { accountPhotoPrefix } from '@/modules/core/domain/account-photo';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  type AccountDeletionApp,
  seedAccount,
  signIn,
} from '@/tests/test-support/account-deletion-app';
import { multipartFile } from '@/tests/test-support/multipart';

export interface PhotoPerson {
  id: string;
  email: string;
  cookie: string;
}

export interface SignedInPhotoPersonInput {
  server: AccountDeletionApp;
  /** For a User whose ID must start like another's. */
  id?: string;
}

/** A User who can sign in, signed in once; a call per session. */
export async function signedInPhotoPerson({
  server,
  id = randomUUID(),
}: SignedInPhotoPersonInput): Promise<PhotoPerson> {
  const email = `${id}@photo.test`;
  await seedAccount({ id, name: 'Rafaela Nunes', email });
  const cookie = await signIn({ app: server.app, email });
  return { id, email, cookie };
}

export interface PictureInput {
  width: number;
  height: number;
  format?: 'png' | 'jpeg' | 'webp';
  /** Its colour, so two pictures differ. */
  red?: number;
}

/** A real picture, made the way a phone or an editor would save it. */
export function picture({
  width,
  height,
  format = 'png',
  red = 200,
}: PictureInput): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: red, g: 80, b: 40 },
    },
  })
    .toFormat(format)
    .toBuffer();
}

export interface PhotoRequestInput {
  app: FastifyTypedInstance;
  cookie: string;
}

export interface UploadPhotoInput extends PhotoRequestInput {
  bytes: Uint8Array;
  /** The form part's name; the route takes only `file`. */
  field?: string;
  /** A text part sent before the file. */
  textBefore?: string;
  filename?: string;
  contentType?: string;
}

export function uploadPhoto({
  app,
  cookie,
  bytes,
  field = 'file',
  textBefore,
  filename = 'photo.png',
  contentType = 'image/png',
}: UploadPhotoInput) {
  const { payload, headers } = multipartFile({
    field,
    textBefore,
    filename,
    contentType,
    bytes,
  });
  return app.inject({
    method: 'PUT',
    url: '/api/v1/account/photo',
    headers: { ...headers, cookie, origin: env.CORS_ORIGIN },
    payload,
  });
}

export function removePhoto({ app, cookie }: PhotoRequestInput) {
  return app.inject({
    method: 'DELETE',
    url: '/api/v1/account/photo',
    headers: { cookie, origin: env.CORS_ORIGIN },
  });
}

export function readPhoto({ app, cookie }: PhotoRequestInput) {
  return app.inject({
    method: 'GET',
    url: '/api/v1/account/photo',
    headers: { cookie, origin: env.CORS_ORIGIN },
  });
}

/** What the User's `image` holds now; undefined once the User is gone. */
export async function storedKey(
  id: string,
): Promise<string | null | undefined> {
  const [row] = await db
    .select({ image: user.image })
    .from(user)
    .where(eq(user.id, id));
  return row?.image;
}

export interface FilesOfInput {
  server: AccountDeletionApp;
  id: string;
}

/** Every file under the User's own prefix, as anyone listing the bucket would find them. */
export function filesOf({ server, id }: FilesOfInput): Promise<string[]> {
  return server.storage.list({
    prefix: accountPhotoPrefix({ userId: UserId.from(id) }),
  });
}

/** The address the fake storage gives a key. */
export function addressOf(key: string): string {
  return `https://storage.test/church/${key}`;
}
