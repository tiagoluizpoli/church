import { spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

/**
 * Drives the real `wrapper:unattended` script against a temporary home, so the
 * personal Claude settings it edits are never the developer's own.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const UNATTENDED = resolve(REPO_ROOT, 'tooling/wrapper/unattended.ts');

/** Odd spacing and no final newline: only a byte copy restores it. */
const ORIGINAL = `{ "theme":"dark",
\t"permissions": {
      "allow": ["Bash(make *)", "Bash(git *)"],
      "deny": ["Bash(git push --force *)"],
      "defaultMode": "default" ,
      "additionalDirectories": ["~/notes"]
  },
  "enabledMcpjsonServers": ["context7"]}`;

/** What an unattended run may run, by command name. */
const PROFILE_COMMANDS = [
  // The tools of a wrapper run.
  ...['git', 'gh', 'bun', 'mise', 'ssh', 'orca', 'orca-ide'],
  // Read-only shell tools.
  ...['basename', 'cat', 'cut', 'df', 'diff', 'dirname', 'du', 'free'],
  ...['grep', 'head', 'jq', 'ls', 'nproc', 'pgrep', 'ps', 'pwd', 'readlink'],
  ...['realpath', 'rg', 'stat', 'tail', 'tr', 'uptime', 'wc', 'which'],
];
const PROFILE_ALLOW = PROFILE_COMMANDS.map((name) => `Bash(${name} *)`);
const PROFILE_DIRECTORIES = [
  '~/orca/workspaces',
  '~/.local/state/agent-runs',
  '~/.local/state/church',
];

let sandbox: string;
let configDir: string;
let settings: string;

function run(args: string[], env: Record<string, string> = {}) {
  return spawnSync(process.execPath, [UNATTENDED, ...args], {
    cwd: sandbox,
    encoding: 'utf8',
    env: { HOME: sandbox, PATH: '', ...env },
  });
}

function writeSettings(content: string): void {
  mkdirSync(configDir, { recursive: true });
  writeFileSync(settings, content);
}

beforeEach(() => {
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'church-unattended-')));
  configDir = join(sandbox, '.claude');
  settings = join(configDir, 'settings.json');
});

afterEach(() => {
  rmSync(sandbox, { force: true, recursive: true });
});

describe('wrapper:unattended', () => {
  it('restores the settings byte for byte after on then off', () => {
    writeSettings(ORIGINAL);

    const on = run(['on']);

    expect(on.stderr).toBe('');
    expect(on.status).toBe(0);
    expect(readFileSync(settings, 'utf8')).not.toBe(ORIGINAL);

    const off = run(['off']);

    expect(off.stderr).toBe('');
    expect(off.status).toBe(0);
    expect(readFileSync(settings, 'utf8')).toBe(ORIGINAL);
    expect(readdirSync(configDir)).toEqual(['settings.json']);
  });

  it('adds the profile and leaves deny rules and other keys unchanged', () => {
    writeSettings(ORIGINAL);

    run(['on']);

    // `Bash(git *)` was already there, so it is not repeated.
    const added = PROFILE_ALLOW.filter((rule) => rule !== 'Bash(git *)');
    expect(JSON.parse(readFileSync(settings, 'utf8'))).toStrictEqual({
      theme: 'dark',
      permissions: {
        allow: ['Bash(make *)', 'Bash(git *)', ...added],
        deny: ['Bash(git push --force *)'],
        defaultMode: 'default',
        additionalDirectories: ['~/notes', ...PROFILE_DIRECTORIES],
      },
      enabledMcpjsonServers: ['context7'],
    });
  });

  it('refuses a second on, keeping the original backup', () => {
    writeSettings(ORIGINAL);
    run(['on']);
    const applied = readFileSync(settings, 'utf8');

    const again = run(['on']);

    expect(again.status).toBe(1);
    expect(again.stderr).toBe(
      `✖ the unattended profile is already on (${settings}.unattended-backup exists): run wrapper:unattended off first\n`,
    );
    expect(readFileSync(settings, 'utf8')).toBe(applied);
    expect(readFileSync(`${settings}.unattended-backup`, 'utf8')).toBe(
      ORIGINAL,
    );
  });

  it('refuses off without a backup, leaving the settings alone', () => {
    writeSettings(ORIGINAL);

    const off = run(['off']);

    expect(off.status).toBe(1);
    expect(off.stderr).toBe(
      `✖ the unattended profile is not on: there is no ${settings}.unattended-backup\n`,
    );
    expect(readFileSync(settings, 'utf8')).toBe(ORIGINAL);
  });

  it('creates a missing settings file and removes it again', () => {
    const on = run(['on']);

    expect(on.stderr).toBe('');
    expect(on.status).toBe(0);
    expect(JSON.parse(readFileSync(settings, 'utf8'))).toStrictEqual({
      permissions: {
        allow: PROFILE_ALLOW,
        additionalDirectories: PROFILE_DIRECTORIES,
      },
    });

    const off = run(['off']);

    expect(off.stderr).toBe('');
    expect(off.status).toBe(0);
    expect(existsSync(settings)).toBe(false);
    expect(readdirSync(configDir)).toEqual([]);
  });

  it('refuses a second on after one that created the settings file', () => {
    run(['on']);

    const again = run(['on']);

    expect(again.status).toBe(1);
    expect(again.stderr).toBe(
      `✖ the unattended profile is already on (${settings}.unattended-absent exists): run wrapper:unattended off first\n`,
    );
    run(['off']);
    expect(existsSync(settings)).toBe(false);
  });

  it.each([
    ['without an argument', []],
    ['on an unknown argument', ['of']],
    ['on an extra argument', ['off', 'now']],
  ])('prints the usage %s, changing nothing', (_, args) => {
    writeSettings(ORIGINAL);
    run(['on']);
    const applied = readFileSync(settings, 'utf8');

    const result = run(args);

    expect(result.status).toBe(1);
    expect(result.stderr).toBe('✖ usage: bun run wrapper:unattended on|off\n');
    expect(readFileSync(settings, 'utf8')).toBe(applied);
  });

  it.each([
    ['not valid JSON', '{ "theme": ', 'is not valid JSON'],
    ['not an object', '[]', 'must hold a JSON object'],
    [
      'permissions of another shape',
      '{ "permissions": [] }',
      'has a permissions that is not an object',
    ],
    [
      'an allow list of another shape',
      '{ "permissions": { "allow": "Bash(ls *)" } }',
      'has a permissions.allow that is not a list',
    ],
  ])('refuses settings that are %s, writing nothing', (_, content, problem) => {
    writeSettings(content);

    const result = run(['on']);

    expect(result.status).toBe(1);
    expect(result.stderr).toBe(`✖ ${settings} ${problem}\n`);
    expect(readFileSync(settings, 'utf8')).toBe(content);
    expect(readdirSync(configDir)).toEqual(['settings.json']);
  });

  it('edits the settings of CLAUDE_CONFIG_DIR when it is set', () => {
    configDir = join(sandbox, 'elsewhere');
    settings = join(configDir, 'settings.json');
    writeSettings(ORIGINAL);

    const on = run(['on'], { CLAUDE_CONFIG_DIR: configDir });

    expect(on.stderr).toBe('');
    expect(readFileSync(`${settings}.unattended-backup`, 'utf8')).toBe(
      ORIGINAL,
    );
    expect(existsSync(join(sandbox, '.claude'))).toBe(false);
  });

  it('keeps a symlinked settings file a symlink', () => {
    const target = join(sandbox, 'dotfiles-settings.json');
    writeFileSync(target, ORIGINAL);
    mkdirSync(configDir);
    symlinkSync(target, settings);

    run(['on']);
    run(['off']);

    expect(lstatSync(settings).isSymbolicLink()).toBe(true);
    expect(readFileSync(target, 'utf8')).toBe(ORIGINAL);
  });
});
