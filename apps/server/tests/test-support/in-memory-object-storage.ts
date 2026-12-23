import type {
  ListObjectsInput,
  ObjectKeyInput,
  ObjectStorage,
  PutObjectInput,
} from '@lunalabs/file-storage';

/** The object-storage fake HTTP tests inject; `objects` is what was stored. */
export class InMemoryObjectStorage implements ObjectStorage {
  readonly objects = new Map<string, Omit<PutObjectInput, 'key'>>();

  async put({ key, ...object }: PutObjectInput): Promise<void> {
    this.objects.set(key, object);
  }

  async delete({ key }: ObjectKeyInput): Promise<void> {
    this.objects.delete(key);
  }

  async get({ key }: ObjectKeyInput): Promise<Uint8Array | null> {
    return this.objects.get(key)?.body ?? null;
  }

  async exists({ key }: ObjectKeyInput): Promise<boolean> {
    return this.objects.has(key);
  }

  async list({ prefix }: ListObjectsInput): Promise<string[]> {
    return [...this.objects.keys()]
      .filter((key) => key.startsWith(prefix))
      .sort();
  }

  publicUrl({ key }: ObjectKeyInput): string {
    return `https://storage.test/church/${key}`;
  }
}
