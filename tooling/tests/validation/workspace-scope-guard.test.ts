import { describe, expect, it } from 'bun:test';
import {
  getLibOutsideReferenceFailures,
  getWorkspaceScopeFailures,
} from '../../validation/workspace-scope-guard';

describe('workspace scope guard', () => {
  it('passes when all workspaces are @church/ scoped', () => {
    expect(
      getWorkspaceScopeFailures({
        workspaces: [
          { path: 'apps/web/package.json', name: '@church/web' },
          { path: 'apps/server/package.json', name: '@church/server' },
          { path: 'packages/db/package.json', name: '@church/db' },
        ],
      }),
    ).toEqual([]);
  });

  it('fails when a workspace name is not scoped', () => {
    expect(
      getWorkspaceScopeFailures({
        workspaces: [
          { path: 'apps/web/package.json', name: 'web' },
          { path: 'apps/server/package.json', name: '@church/server' },
        ],
      }),
    ).toEqual([
      "apps/web/package.json: workspace name 'web' must start with '@church/'",
    ]);
  });

  it('fails when a workspace name is scoped to a different org', () => {
    expect(
      getWorkspaceScopeFailures({
        workspaces: [{ path: 'packages/ui/package.json', name: '@other/ui' }],
      }),
    ).toEqual([
      "packages/ui/package.json: workspace name '@other/ui' must start with '@church/'",
    ]);
  });

  it('fails for multiple unscoped workspaces', () => {
    const failures = getWorkspaceScopeFailures({
      workspaces: [
        { path: 'apps/web/package.json', name: 'web' },
        { path: 'packages/db/package.json', name: 'db' },
        { path: 'apps/server/package.json', name: '@church/server' },
      ],
    });

    expect(failures).toHaveLength(2);
    expect(failures).toContain(
      "apps/web/package.json: workspace name 'web' must start with '@church/'",
    );
    expect(failures).toContain(
      "packages/db/package.json: workspace name 'db' must start with '@church/'",
    );
  });

  it('fails when workspace name is missing', () => {
    expect(
      getWorkspaceScopeFailures({
        workspaces: [{ path: 'apps/web/package.json', name: undefined }],
      }),
    ).toEqual([
      "apps/web/package.json: workspace name 'undefined' must start with '@church/'",
    ]);
  });

  it('passes when a libs/ workspace is @lunalabs/ scoped', () => {
    expect(
      getWorkspaceScopeFailures({
        workspaces: [
          { path: 'libs/time/package.json', name: '@lunalabs/time' },
        ],
      }),
    ).toEqual([]);
  });

  it('fails when a libs/ workspace is @church/ scoped', () => {
    expect(
      getWorkspaceScopeFailures({
        workspaces: [{ path: 'libs/time/package.json', name: '@church/clock' }],
      }),
    ).toEqual([
      "libs/time/package.json: workspace name '@church/clock' must start with '@lunalabs/'",
    ]);
  });

  it('fails when an apps/ or packages/ workspace is @lunalabs/ scoped', () => {
    expect(
      getWorkspaceScopeFailures({
        workspaces: [
          { path: 'packages/db/package.json', name: '@lunalabs/db' },
        ],
      }),
    ).toEqual([
      "packages/db/package.json: workspace name '@lunalabs/db' must start with '@church/'",
    ]);
  });
});

describe('libs self-contained guard', () => {
  it('passes lib files that stay inside their package', () => {
    expect(
      getLibOutsideReferenceFailures({
        files: [
          {
            path: 'libs/time/package.json',
            content: '{"scripts":{"test:unit":"vitest run"}}',
          },
          { path: 'libs/time/tsconfig.json', content: '{"include":["./src"]}' },
        ],
      }),
    ).toEqual([]);
  });

  it('fails a lib script, config or env schema that reaches ../../', () => {
    expect(
      getLibOutsideReferenceFailures({
        files: [
          {
            path: 'libs/email/package.json',
            content:
              '{"scripts":{"test:unit:related":"bun ../../tooling/validation/vitest-related.ts"}}',
          },
          {
            path: 'libs/file-storage/.env.schema',
            content: '# @import(../../)',
          },
        ],
      }),
    ).toEqual([
      "libs/email/package.json: references '../../'; a libs/ package must stand alone (ADR-0028)",
      "libs/file-storage/.env.schema: references '../../'; a libs/ package must stand alone (ADR-0028)",
    ]);
  });
});
