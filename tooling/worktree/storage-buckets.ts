import {
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectsCommand,
  HeadBucketCommand,
  ListBucketsCommand,
  ListObjectsV2Command,
  PutBucketPolicyCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { LOCAL_STORAGE_TARGET, type StorageTarget } from './storage-targets';

/**
 * Bucket lifecycle on the root Compose RustFS (docker-compose.yml `storage`,
 * ADR-0005) or shared mode's storage (ADR-0018) for worktree bootstrap,
 * prune and removal, and CI. Only ever `church-*` buckets; listing uses
 * `ListAllMyBuckets`, which a shared-mode key scoped to them is granted.
 */

export interface BucketInput {
  client: S3Client;
  bucket: string;
}

/** Anonymous GET of `public/*` only; everything else stays private. */
function publicReadPolicy(input: Pick<BucketInput, 'bucket'>): string {
  return JSON.stringify({
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Principal: { AWS: ['*'] },
        Action: ['s3:GetObject'],
        Resource: [`arn:aws:s3:::${input.bucket}/public/*`],
      },
    ],
  });
}

async function bucketExists({ client, bucket }: BucketInput): Promise<boolean> {
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    return true;
  } catch (error) {
    if (
      error instanceof S3ServiceException &&
      error.$metadata.httpStatusCode === 404
    ) {
      return false;
    }
    throw error;
  }
}

/** Creates the bucket when missing and (re)applies the public-read policy.
 * Returns whether it was created. Rerunnable. */
export async function ensurePublicReadBucket(
  input: BucketInput,
): Promise<boolean> {
  const created = !(await bucketExists(input));
  if (created) {
    await input.client.send(new CreateBucketCommand({ Bucket: input.bucket }));
  }
  await input.client.send(
    new PutBucketPolicyCommand({
      Bucket: input.bucket,
      Policy: publicReadPolicy({ bucket: input.bucket }),
    }),
  );
  return created;
}

/** Deletes every object; the bucket and its policy stay. */
export async function emptyBucket({
  client,
  bucket,
}: BucketInput): Promise<void> {
  for (;;) {
    const { Contents = [] } = await client.send(
      new ListObjectsV2Command({ Bucket: bucket }),
    );
    if (Contents.length === 0) return;
    const { Errors = [] } = await client.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: Contents.map(({ Key }) => ({ Key })), Quiet: true },
      }),
    );
    // An object that cannot be deleted would be listed again forever.
    if (Errors.length > 0) {
      const failed = Errors.map(({ Key, Code }) => `${Key}: ${Code}`);
      throw new Error(`Could not empty ${bucket}: ${failed.join(', ')}`);
    }
  }
}

/** Empties and deletes the bucket; false when it was already absent. */
export async function deleteBucket(input: BucketInput): Promise<boolean> {
  if (!(await bucketExists(input))) return false;
  await emptyBucket(input);
  await input.client.send(new DeleteBucketCommand({ Bucket: input.bucket }));
  return true;
}

export async function listBuckets(
  input: Pick<BucketInput, 'client'>,
): Promise<string[]> {
  const { Buckets = [] } = await input.client.send(new ListBucketsCommand({}));
  return Buckets.flatMap(({ Name }) => (Name ? [Name] : []));
}

interface StorageClientInput {
  /** Defaults to the root Compose RustFS and its local credentials. */
  target?: StorageTarget;
}

/** A path-style client for the target's endpoint, with its key. */
export function storageClient({
  target = LOCAL_STORAGE_TARGET,
}: StorageClientInput = {}): S3Client {
  const { endpoint, accessKeyId, secretAccessKey } = target;
  return new S3Client({
    endpoint,
    region: 'us-east-1',
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  });
}

// CI has no db:bootstrap: `bun tooling/worktree/storage-buckets.ts <bucket>`
// creates the job's bucket on its RustFS service container (at S3_ENDPOINT
// with the S3_* key when set, as in the E2E jobs and shared-mode reseeds).
if (import.meta.main) {
  const [bucket] = process.argv.slice(2);
  if (!bucket) throw new Error('Usage: storage-buckets.ts <bucket>');
  const { S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
  const target = {
    endpoint: S3_ENDPOINT ?? LOCAL_STORAGE_TARGET.endpoint,
    accessKeyId: S3_ACCESS_KEY_ID ?? LOCAL_STORAGE_TARGET.accessKeyId,
    secretAccessKey:
      S3_SECRET_ACCESS_KEY ?? LOCAL_STORAGE_TARGET.secretAccessKey,
  };
  await ensurePublicReadBucket({ client: storageClient({ target }), bucket });
  console.log(`storage bucket ${bucket}: ready, public/* readable`);
}
