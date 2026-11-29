import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

/**
 * `bun run wrapper:unattended on|off` (#1293): gets an unattended run ready
 * and restores the personal Claude settings afterwards: `settings.json` in
 * `CLAUDE_CONFIG_DIR`, or in `~/.claude`.
 *
 * - `on` copies the settings to a backup next to them, then adds the allow
 *   rules and extra directories of `.claude/unattended-profile.json`. Deny
 *   rules and every other key keep their values. Without a settings file it
 *   writes one, and leaves a marker saying there was none.
 * - `off` writes the backup back byte for byte and deletes it, or removes the
 *   settings file `on` created.
 * - `on` refuses while a backup or marker exists, so the original is never
 *   overwritten; `off` refuses without one.
 *
 * The settings are written in place, so a symlinked file stays a symlink.
 */

const PROFILE = resolve(
  import.meta.dir,
  '../../.claude/unattended-profile.json',
);

const USAGE = 'usage: bun run wrapper:unattended on|off';

const configDir =
  process.env.CLAUDE_CONFIG_DIR ||
  join(process.env.HOME ?? homedir(), '.claude');
const settings = join(configDir, 'settings.json');
const backup = `${settings}.unattended-backup`;
/** Stands in for the backup when `on` found no settings file. */
const absent = `${settings}.unattended-absent`;

interface FailInput {
  message: string;
}

function fail({ message }: FailInput): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The settings file's content; refused when `on` could not merge into it. */
function readSettings(): Json {
  const raw = readFileSync(settings, 'utf8');
  let content: unknown;
  try {
    content = JSON.parse(raw);
  } catch {
    fail({ message: `${settings} is not valid JSON` });
  }
  if (!isObject(content)) {
    fail({ message: `${settings} must hold a JSON object` });
  }
  const { permissions = {} } = content;
  if (!isObject(permissions)) {
    fail({ message: `${settings} has a permissions that is not an object` });
  }
  for (const key of ['allow', 'additionalDirectories']) {
    if (permissions[key] !== undefined && !Array.isArray(permissions[key])) {
      fail({
        message: `${settings} has a permissions.${key} that is not a list`,
      });
    }
  }
  return content;
}

interface UnionInput {
  current: unknown;
  added: string[];
}

/** The current entries in their order, then the profile's missing ones. */
function union({ current, added }: UnionInput): unknown[] {
  const entries = Array.isArray(current) ? current : [];
  return [...entries, ...added.filter((entry) => !entries.includes(entry))];
}

interface ApplyInput {
  current: Json;
}

function applyProfile({ current }: ApplyInput): Json {
  const profile = JSON.parse(readFileSync(PROFILE, 'utf8')).permissions;
  const permissions = (current.permissions ?? {}) as Json;
  return {
    ...current,
    permissions: {
      ...permissions,
      allow: union({ current: permissions.allow, added: profile.allow }),
      additionalDirectories: union({
        current: permissions.additionalDirectories,
        added: profile.additionalDirectories,
      }),
    },
  };
}

function on(): void {
  const taken = [backup, absent].find((path) => existsSync(path));
  if (taken !== undefined) {
    fail({
      message: `the unattended profile is already on (${taken} exists): run wrapper:unattended off first`,
    });
  }
  const found = existsSync(settings);
  const current = found ? readSettings() : {};
  const applied = applyProfile({ current });
  if (found) {
    copyFileSync(settings, backup, constants.COPYFILE_EXCL);
  } else {
    mkdirSync(configDir, { recursive: true });
    writeFileSync(absent, '', { flag: 'wx' });
  }
  writeFileSync(settings, `${JSON.stringify(applied, null, 2)}\n`);
  console.log(`unattended profile on: ${settings}`);
}

function off(): void {
  if (existsSync(backup)) {
    writeFileSync(settings, readFileSync(backup));
    rmSync(backup);
  } else if (existsSync(absent)) {
    rmSync(settings, { force: true });
    rmSync(absent);
  } else {
    fail({
      message: `the unattended profile is not on: there is no ${backup}`,
    });
  }
  console.log(`unattended profile off: ${settings} restored`);
}

const [action, ...rest] = process.argv.slice(2);
if (rest.length === 0 && action === 'on') on();
else if (rest.length === 0 && action === 'off') off();
else fail({ message: USAGE });
