import type { ObjectStorage } from '@lunalabs/file-storage';
import type { ChurchId } from '../../branded-ids';

export interface NormaliseLogoInput {
  bytes: Uint8Array;
}

export interface StoreChurchLogoInput {
  objectStorage: ObjectStorage;
  churchId: ChurchId;
  bytes: Uint8Array;
}
