import type { AppConfig } from '@church/app-config';

export interface BuildServerConfigInput {
  /** The shared config the server starts from. */
  config: AppConfig;
  /** `UNDO_WINDOW_SECONDS`, already validated by the server env contract. */
  undoWindowSeconds: number;
}
