import type { ObjectStorage } from '@lunalabs/file-storage';
import type { ChurchId } from '../../branded-ids/church-id';

export interface NormaliseLogoInput {
  bytes: Uint8Array;
}

export interface StoreChurchLogoInput {
  objectStorage: ObjectStorage;
  churchId: ChurchId;
  bytes: Uint8Array;
}
