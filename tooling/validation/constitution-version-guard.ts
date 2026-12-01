import {
  type ExecFileSyncOptionsWithStringEncoding,
  execFileSync,
} from 'node:child_process';
import { resolveBase } from './base-commit';

const CONSTITUTION_PATH = '.specify/memory/constitution.md';
const VERSION_PATTERN = /^\*\*Version\*\*:\s*(\d+\.\d+\.\d+)/m;

const QUIET: ExecFileSyncOptionsWithStringEncoding = {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'ignore'],
};

export interface ConstitutionVersionCheck {
  constitutionChanged: boolean;
  versionChanged: boolean;
  baseVersion: string | null;
  headVersion: string | null;
  valid: boolean;
  failure: string | null;
}

/**
 * Read file content at a git ref. Returns null if the file doesn't exist at
 * that ref.
 */
export function getFileAtRef({
  path,
  ref,
}: {
  path: string;
  ref: string;
}): string | null {
  try {
    return execFileSync('git', ['show', `${ref}:${path}`], QUIET);
  } catch {
    return null;
  }
}

/**
 * Extract version from constitution content. Returns null if no version
 * found.
 */
export function extractVersion({
  content,
}: {
  content: string;
}): string | null {
  const match = content.match(VERSION_PATTERN);
  return match?.[1] ?? null;
}

/**
 * Check if constitution amendment bumped the version. Returns check result
 * with validity and failure message.
 */
export function checkConstitutionVersionBump({
  baseRef,
}: {
  baseRef: string;
}): ConstitutionVersionCheck {
  const baseContent = getFileAtRef({ path: CONSTITUTION_PATH, ref: baseRef });
  const headContent = getFileAtRef({ path: CONSTITUTION_PATH, ref: 'HEAD' });

  // Constitution missing at HEAD is an error (guard should not pass)
  if (!headContent) {
    return {
      constitutionChanged: false,
      versionChanged: false,
      baseVersion: null,
      headVersion: null,
      valid: false,
      failure: `${CONSTITUTION_PATH}: file missing at HEAD`,
    };
  }

  // Constitution missing at base (new file) is valid
  if (!baseContent) {
    return {
      constitutionChanged: false,
      versionChanged: false,
      baseVersion: null,
      headVersion: extractVersion({ content: headContent }),
      valid: true,
      failure: null,
    };
  }

  const baseVersion = extractVersion({ content: baseContent });
  const headVersion = extractVersion({ content: headContent });

  const constitutionChanged = baseContent !== headContent;
  const versionChanged = baseVersion !== headVersion;

  if (constitutionChanged && !versionChanged) {
    return {
      constitutionChanged,
      versionChanged,
      baseVersion,
      headVersion,
      valid: false,
      failure: `${CONSTITUTION_PATH}: constitution amended without version bump (version ${headVersion ?? 'missing'} unchanged from base)`,
    };
  }

  return {
    constitutionChanged,
    versionChanged,
    baseVersion,
    headVersion,
    valid: true,
    failure: null,
  };
}

/** The base to compare with: `--base`, else the shared base order (#1273). */
function readBaseRef(): string {
  const baseRefIndex = process.argv.indexOf('--base');
  if (baseRefIndex === -1) return resolveBase();
  const baseRefArg = process.argv[baseRefIndex + 1];
  if (!baseRefArg) throw new Error('--base needs a ref');
  return resolveBase({ explicit: baseRefArg });
}

if (import.meta.main) {
  try {
    const baseRef = readBaseRef();
    const result = checkConstitutionVersionBump({ baseRef });
    if (!result.valid && result.failure) {
      console.error(result.failure);
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
