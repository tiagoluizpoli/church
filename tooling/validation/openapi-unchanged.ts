import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { isCommit, requireMergeBase } from './base-commit';
import { getFileAtRef } from './constitution-version-guard';

const REPO_ROOT = resolve(import.meta.dir, '../..');
/** The branch the modules effort merges into (#1534); its PRs keep the document byte-identical. */
const MODULES_BRANCH = 'develop-modules';
const REMOTE_MODULES_BASE = `origin/${MODULES_BRANCH}`;
/** Its remote branch first, as CI has it; a missing one fails closed in requireMergeBase. */
const MODULES_BASES = [REMOTE_MODULES_BASE, MODULES_BRANCH];
const DOCUMENT_PATH = 'apps/server/auto-generated-api.yaml';
const LOG_PATH = 'docs/modules-behaviour-changes.md';
const HTTP_METHODS = new Set([
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
]);
const API_KEY = /`api:([^`]+)`/g;

export interface OpenApiComparison {
  /** The document generated at the merge base with develop-modules. */
  base: string;
  /** The document generated at HEAD. */
  head: string;
  /** docs/modules-behaviour-changes.md at HEAD. */
  log: string;
  /** The log at the merge base; null when it did not exist there. */
  baseLog: string | null;
}

type PathItem = Record<string, unknown>;

interface OpenApiDocument {
  paths?: Record<string, PathItem>;
  [section: string]: unknown;
}

/**
 * Each operation's comparable form by its id: the operationId, or
 * `<METHOD> <path>` for one without. Fields shared by the whole path item,
 * such as its parameters, count as part of each of its operations.
 */
function readOperations({ paths = {} }: OpenApiDocument): Map<string, string> {
  const operations = new Map<string, string>();
  for (const [path, pathItem] of Object.entries(paths)) {
    const shared = Object.fromEntries(
      Object.entries(pathItem).filter(([key]) => !HTTP_METHODS.has(key)),
    );
    for (const [method, operation] of Object.entries(pathItem)) {
      if (!HTTP_METHODS.has(method)) continue;
      const { operationId } = operation as { operationId?: string };
      const id = operationId ?? `${method.toUpperCase()} ${path}`;
      operations.set(id, JSON.stringify({ method, operation, path, shared }));
    }
  }
  return operations;
}

function getChangedOperations({
  base,
  head,
}: {
  base: OpenApiDocument;
  head: OpenApiDocument;
}): string[] {
  const baseOperations = readOperations(base);
  const headOperations = readOperations(head);
  const ids = new Set([...baseOperations.keys(), ...headOperations.keys()]);
  return [...ids]
    .filter((id) => baseOperations.get(id) !== headOperations.get(id))
    .sort();
}

/** Top-level sections other than `paths` whose content differs. */
function getChangedSections({
  base,
  head,
}: {
  base: OpenApiDocument;
  head: OpenApiDocument;
}): string[] {
  const sections = new Set([...Object.keys(base), ...Object.keys(head)]);
  sections.delete('paths');
  return [...sections]
    .filter(
      (section) =>
        JSON.stringify(base[section]) !== JSON.stringify(head[section]),
    )
    .sort();
}

/** How many rows of the Log table carry each key; a key twice in one row counts once. */
function countApiKeyRows(log: string): Map<string, number> {
  const table = log.split(/^## Log$/m)[1] ?? '';
  const rowsByKey = new Map<string, number>();
  for (const row of table.split('\n')) {
    const keys = new Set([...row.matchAll(API_KEY)].map(([, id]) => id ?? ''));
    for (const key of keys) rowsByKey.set(key, (rowsByKey.get(key) ?? 0) + 1);
  }
  return rowsByKey;
}

/** The failures, one per line; empty when the documents match or every difference is logged. */
export function checkOpenApiUnchanged({
  base,
  head,
  log,
  baseLog,
}: OpenApiComparison): string[] {
  if (base === head) return [];
  const documents = {
    base: Bun.YAML.parse(base) as OpenApiDocument,
    head: Bun.YAML.parse(head) as OpenApiDocument,
  };
  const changedSections = getChangedSections(documents);
  const changedOperations = getChangedOperations(documents);
  if (changedSections.length === 0 && changedOperations.length === 0) {
    return [
      'the OpenAPI document is not byte-identical, though no operation or section differs',
    ];
  }

  // A key explains a change only in a row this branch added: an earlier row
  // excuses only its own change, so the key must sit in more rows than at the base.
  const logged = countApiKeyRows(baseLog ?? '');
  const explained = new Set(
    [...countApiKeyRows(log)]
      .filter(([key, rows]) => rows > (logged.get(key) ?? 0))
      .map(([key]) => key),
  );
  const sectionFailures = changedSections.map(
    (section) =>
      `${section}: the OpenAPI document changed outside any operation; no api: key can explain it`,
  );
  const operationFailures = changedOperations
    .filter((id) => !explained.has(id))
    .map(
      (id) =>
        `${id}: the OpenAPI operation changed; log \`api:${id}\` in ${LOG_PATH} if the change is intended`,
    );
  return [...sectionFailures, ...operationFailures];
}

function run({
  args,
  command,
  cwd,
}: {
  args: string[];
  command: string;
  cwd: string;
}): void {
  execFileSync(command, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'] });
}

/** Generates the document at `commit` in a throwaway worktree, with its own install. */
function generateAtCommit(commit: string): string {
  const worktree = mkdtempSync(join(tmpdir(), 'openapi-base-'));
  run({
    args: ['worktree', 'add', '--detach', '--quiet', worktree, commit],
    command: 'git',
    cwd: REPO_ROOT,
  });
  try {
    // Local runs read the worktree's configuration; CI's comes from the job env.
    const localEnv = join(REPO_ROOT, '.env.local');
    if (existsSync(localEnv))
      copyFileSync(localEnv, join(worktree, '.env.local'));
    run({
      args: ['install', '--frozen-lockfile'],
      command: 'bun',
      cwd: worktree,
    });
    run({
      args: ['run', 'export:openapi'],
      command: 'bun',
      cwd: join(worktree, 'apps/server'),
    });
    return readFileSync(join(worktree, DOCUMENT_PATH), 'utf8');
  } finally {
    run({
      args: ['worktree', 'remove', '--force', worktree],
      command: 'git',
      cwd: REPO_ROOT,
    });
  }
}

/** Generates the document from the working tree without touching the committed one. */
function generateAtHead(): string {
  const directory = mkdtempSync(join(tmpdir(), 'openapi-head-'));
  const output = join(directory, 'api.yaml');
  try {
    run({
      args: ['run', 'export:openapi', output],
      command: 'bun',
      cwd: join(REPO_ROOT, 'apps/server'),
    });
    return readFileSync(output, 'utf8');
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
}

/**
 * Whether a pull request into `baseRef` keeps the document byte-identical:
 * one into develop-modules, or into a spec branch, whose ticket PRs run the
 * Develop Gate as their per-ticket check. Outside a pull request (no base) the
 * check always runs.
 */
export function checksOpenApiForBase({
  baseRef,
}: {
  baseRef: string | undefined;
}): boolean {
  return !baseRef || baseRef === MODULES_BRANCH || baseRef.startsWith('spec/');
}

if (import.meta.main) {
  const { GITHUB_BASE_REF } = process.env;
  if (!checksOpenApiForBase({ baseRef: GITHUB_BASE_REF })) {
    console.log(
      `openapi-unchanged: skipped, a pull request into ${GITHUB_BASE_REF} may change the API.`,
    );
    process.exit(0);
  }
  const ref =
    MODULES_BASES.find((candidate) => isCommit({ ref: candidate })) ??
    REMOTE_MODULES_BASE;
  const mergeBase = requireMergeBase({ ref });
  const logPath = join(REPO_ROOT, LOG_PATH);
  const failures = checkOpenApiUnchanged({
    base: generateAtCommit(mergeBase),
    head: generateAtHead(),
    log: readFileSync(logPath, 'utf8'),
    baseLog: getFileAtRef({ path: LOG_PATH, ref: mergeBase }),
  });
  if (failures.length > 0) {
    console.error(
      `The OpenAPI document differs from the merge base with ${MODULES_BRANCH} (${mergeBase.slice(0, 12)}):\n${failures.join('\n')}`,
    );
    process.exitCode = 1;
  }
}
