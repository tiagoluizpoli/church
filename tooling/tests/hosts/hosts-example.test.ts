import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { parseHosts } from '../../hosts/hosts-config';

const EXAMPLE = resolve(
  import.meta.dir,
  '../../hosts/church-hosts.example.json',
);

describe('church-hosts.example.json', () => {
  it('lists local-mode machines', () => {
    const machines = parseHosts({
      content: JSON.parse(readFileSync(EXAMPLE, 'utf8')),
      localClonePath: '/clone',
    });

    expect(machines.length).toBeGreaterThan(1);
    expect(machines.map(({ services }) => services)).toEqual(
      machines.map(() => 'local'),
    );
  });
});
