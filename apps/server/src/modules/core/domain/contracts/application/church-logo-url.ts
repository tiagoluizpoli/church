import type { ObjectStorage } from '@lunalabs/file-storage';

export interface ChurchLogoUrlInput {
  objectStorage: Pick<ObjectStorage, 'publicUrl'>;
  logoKey: string | null;
}
