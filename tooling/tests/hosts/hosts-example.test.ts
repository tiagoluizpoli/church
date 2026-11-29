import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { parseHosts } from '../../hosts/hosts-config';
import { LOCAL_DATABASE_SERVER_URL } from '../../worktree/database-targets';

const EXAMPLE = resolve(
  import.meta.dir,
  '../../hosts/church-hosts.example.json',
);

describe('church-hosts.example.json', () => {
  it('tunnels PostgreSQL on the port env:local points a worktree at', () => {
    const machines = parseHosts({
      content: JSON.parse(readFileSync(EXAMPLE, 'utf8')),
      localClonePath: '/clone',
    });

    const ports = machines
      .filter(({ services }) => services === 'tunnel')
      .map(({ tunnelPostgresPort }) => tunnelPostgresPort);

    expect(ports).toEqual([Number(new URL(LOCAL_DATABASE_SERVER_URL).port)]);
  });
});
