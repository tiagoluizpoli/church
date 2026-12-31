import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  NotFound,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import type {
  ListObjectsInput,
  ObjectKeyInput,
  ObjectStorage,
  PutObjectInput,
  S3ObjectStorageConfig,
} from './object-storage';
import { s3Client } from './s3-client';

/** `ObjectStorage` on any S3-compatible host (RustFS), path-style addressed. */
export class S3ObjectStorage implements ObjectStorage {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicBase: string;

  constructor(config: S3ObjectStorageConfig) {
    this.client = s3Client(config);
    this.bucket = config.bucket;
    this.publicBase = config.publicUrl.replace(/\/+$/, '');
  }

  async put(input: PutObjectInput): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType,
        CacheControl: input.cacheControl,
      }),
    );
  }

  async delete(input: ObjectKeyInput): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: input.key }),
    );
  }

  async get(input: ObjectKeyInput): Promise<Uint8Array | null> {
    try {
      const object = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: input.key }),
      );
      return (await object.Body?.transformToByteArray()) ?? null;
    } catch (error) {
      if (error instanceof NoSuchKey) return null;
      throw error;
    }
  }

  async exists(input: ObjectKeyInput): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: input.key }),
      );
      return true;
    } catch (error) {
      if (error instanceof NotFound) return false;
      throw error;
    }
  }

  async list({ prefix }: ListObjectsInput): Promise<string[]> {
    const keys: string[] = [];
    let continuationToken: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      );
      for (const { Key } of page.Contents ?? []) {
        if (Key) keys.push(Key);
      }
      continuationToken = page.IsTruncated
        ? page.NextContinuationToken
        : undefined;
    } while (continuationToken);
    // S3 lists in UTF-8 binary order; sorted here so every host answers alike.
    return keys.sort();
  }

  publicUrl(input: ObjectKeyInput): string {
    return `${this.publicBase}/${input.key.split('/').map(encodeURIComponent).join('/')}`;
  }
}
