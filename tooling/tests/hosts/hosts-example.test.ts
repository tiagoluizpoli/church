import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { parseHosts } from '../../hosts/hosts-config';

const EXAMPLE = resolve(
  import.meta.dir,
  '../../hosts/church-hosts.example.json',
);

describe('church-hosts.example.json', () => {
  // A machine without Docker can't take workers until #1217, so the example
  // shows no tunnel machine.
  it('lists only local-mode machines, with no tunnelled port', () => {
    const machines = parseHosts({
      content: JSON.parse(readFileSync(EXAMPLE, 'utf8')),
      localClonePath: '/clone',
    });

    expect(machines.length).toBeGreaterThan(1);
    expect(
      machines.map(({ services, tunnelPostgresPort }) => ({
        services,
        tunnelPostgresPort,
      })),
    ).toEqual(
      machines.map(() => ({
        services: 'local',
        tunnelPostgresPort: undefined,
      })),
    );
  });
});
