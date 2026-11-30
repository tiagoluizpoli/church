import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { ROOT } from '../env/ci-workflow';

/**
 * #920: the VPS and the homelab ship logs with the same Alloy config, pasted
 * into each Dokploy compose. Host-specific values (the Loki URL, the UI
 * address) live in each service's environment and command, never the config.
 */

interface ComposeConfig {
  content: string;
}

interface ObservabilityCompose {
  configs: Record<string, ComposeConfig>;
}

function readCompose(file: string): ObservabilityCompose {
  const path = resolve(ROOT, 'deployment/observability', file);
  return Bun.YAML.parse(readFileSync(path, 'utf8')) as ObservabilityCompose;
}

describe('observability composes', () => {
  it('give the VPS and the homelab Alloy the same config', () => {
    const vps = readCompose('compose.yml');
    const homelab = readCompose('homelab.compose.yml');
    expect(vps.configs.alloy?.content).toBeString();
    expect(vps.configs.alloy?.content).toBe(homelab.configs.alloy?.content);
  });
});
