import { type AppConfig, appConfigSchema } from '@church/app-config';
import type { BuildServerConfigInput } from './server-config.types';

const SECOND_MS = 1000;

/**
 * The config the server injects: the shared values with the ones the
 * Platform Operator sets per environment (the undo window) filled in.
 */
export function buildServerConfig({
  config,
  undoWindowSeconds,
}: BuildServerConfigInput): AppConfig {
  return appConfigSchema.parse({
    ...config,
    undoWindow: { lengthMs: undoWindowSeconds * SECOND_MS },
  });
}
