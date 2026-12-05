import { appConfig } from '@church/app-config';
import { describe, expect, it } from 'vitest';
import { buildServerConfig } from '@/main/di/server-config';

describe('buildServerConfig', () => {
  it("takes the undo window's length from the server environment value, in seconds", () => {
    const config = buildServerConfig({
      config: appConfig,
      undoWindowSeconds: 3,
    });

    expect(config.undoWindow).toEqual({ lengthMs: 3000 });
  });

  it('leaves every other value as the shared config has it', () => {
    const config = buildServerConfig({
      config: appConfig,
      undoWindowSeconds: 3,
    });

    expect({ ...config, undoWindow: null }).toEqual({
      ...appConfig,
      undoWindow: null,
    });
  });
});
