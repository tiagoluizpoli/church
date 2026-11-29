import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

/**
 * Drives the real `wrapper:board` script with `gh` replaced on PATH by a fake
 * that answers each GraphQL operation (by its name) from a recorded script of
 * answers, one per call, repeating the last, and logs every call.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const BOARD = resolve(REPO_ROOT, 'tooling/wrapper/board.ts');
const ISSUE = 901;
const PROJECT_ID = 'PVT_board';
const OTHER_PROJECT_ID = 'PVT_other';
const FIELD_ID = 'PVTSSF_status';
const ITEM_ID = 'PVTI_existing';
const ADDED_ITEM_ID = 'PVTI_added';
const ISSUE_ID = 'I_issue';
const STATUSES = ['Backlog', 'In progress', 'In review', 'Done'];
const RATE_LIMITED =
  'gh: You have exceeded a secondary rate limit. Please wait a few minutes before you try again. (HTTP 403)';
const SERVER_ERROR =
  'gh: HTTP 502: Bad Gateway (https://api.github.com/graphql)';

let sandbox: string;
let bin: string;

/** One answer of the fake: a JSON body on stdout, or an error on stderr. */
interface Answer {
  data?: unknown;
  stderr?: string;
}

type Script = Record<string, Answer[]>;

const optionId = (name: string) => `opt_${name.replaceAll(' ', '_')}`;

function statusField() {
  return {
    id: FIELD_ID,
    name: 'Status',
    options: STATUSES.map((name) => ({ id: optionId(name), name })),
  };
}

interface BoardItemInput {
  /** Board items the issue already has; empty when it is missing. */
  items?: { id: string; projectId: string }[];
}

/** The `BoardItem` answer: the issue, its board items and the owner's boards. */
function boardItem({
  items = [{ id: ITEM_ID, projectId: PROJECT_ID }],
}: BoardItemInput = {}) {
  return {
    data: {
      repository: {
        issue: {
          id: ISSUE_ID,
          projectItems: {
            nodes: items.map(({ id, projectId }) => ({
              id,
              project: { id: projectId },
            })),
          },
        },
        owner: {
          projectsV2: {
            nodes: [
              { id: OTHER_PROJECT_ID, title: 'Another board', field: null },
              { id: PROJECT_ID, title: 'Church System', field: statusField() },
            ],
          },
        },
      },
    },
  };
}

function setStatus() {
  return {
    data: {
      updateProjectV2ItemFieldValue: { projectV2Item: { id: ITEM_ID } },
    },
  };
}

function addItem() {
  return { data: { addProjectV2ItemById: { item: { id: ADDED_ITEM_ID } } } };
}

function readBack(name: string) {
  return {
    data: {
      node: {
        fieldValueByName: { name, optionId: optionId(name) },
      },
    },
  };
}

function serve(script: Script): void {
  writeFileSync(join(sandbox, 'script.json'), JSON.stringify(script));
}

function run(args: string[]) {
  return spawnSync(process.execPath, [BOARD, ...args], {
    cwd: sandbox,
    encoding: 'utf8',
    env: {
      CHURCH_GH_RETRY_BASE_MS: '1',
      FAKE_GH_DIR: sandbox,
      HOME: sandbox,
      PATH: bin,
    },
  });
}

/** Each logged call: the operation name, then its `-f`/`-F` fields but the query. */
function ghCalls(): string[] {
  const log = join(sandbox, 'gh.log');
  if (!existsSync(log)) return [];
  return readFileSync(log, 'utf8').trimEnd().split('\n');
}

const FAKE_GH = `
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
const dir = process.env.FAKE_GH_DIR;
const args = process.argv.slice(2);
const fields = [];
let operation = 'unknown';
for (let index = 0; index < args.length; index += 1) {
  if (args[index] !== '-f' && args[index] !== '-F') continue;
  const field = args[index + 1];
  if (field.startsWith('query=')) {
    operation = /^(?:query|mutation)\\s+(\\w+)/.exec(field.slice(6))?.[1] ?? 'unnamed';
  } else {
    fields.push(field);
  }
}
appendFileSync(dir + '/gh.log', [args[0], args[1], operation, ...fields].join(' ') + '\\n');
const script = JSON.parse(readFileSync(dir + '/script.json', 'utf8'));
const answers = script[operation];
if (args[0] !== 'api' || args[1] !== 'graphql' || answers === undefined) {
  console.error('fake gh: no answer for ' + operation);
  process.exit(1);
}
const countsFile = dir + '/counts.json';
const counts = existsSync(countsFile) ? JSON.parse(readFileSync(countsFile, 'utf8')) : {};
const count = counts[operation] ?? 0;
counts[operation] = count + 1;
writeFileSync(countsFile, JSON.stringify(counts));
const answer = answers[Math.min(count, answers.length - 1)];
if (answer.stderr !== undefined) {
  console.error(answer.stderr);
  process.exit(1);
}
console.log(JSON.stringify(answer.data));
`;

beforeEach(() => {
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'church-board-')));
  bin = join(sandbox, 'bin');
  mkdirSync(bin);
  const fakeGh = join(bin, 'gh');
  writeFileSync(fakeGh, `#!${process.execPath}\n${FAKE_GH}`);
  chmodSync(fakeGh, 0o755);
});

afterEach(() => {
  rmSync(sandbox, { force: true, recursive: true });
});

describe('wrapper:board', () => {
  it('still moves the issue when gh answers once with a secondary rate limit', () => {
    serve({
      BoardItem: [{ stderr: RATE_LIMITED }, { data: boardItem() }],
      SetBoardStatus: [{ data: setStatus() }],
      BoardItemStatus: [{ data: readBack('In progress') }],
    });

    const result = run([String(ISSUE), 'In progress']);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(`#${ISSUE} is In progress on Church System\n`);
    expect(ghCalls()).toEqual([
      `api graphql BoardItem owner={owner} repo={repo} number=${ISSUE}`,
      `api graphql BoardItem owner={owner} repo={repo} number=${ISSUE}`,
      `api graphql SetBoardStatus project=${PROJECT_ID} item=${ITEM_ID} field=${FIELD_ID} option=${optionId('In progress')}`,
      `api graphql BoardItemStatus item=${ITEM_ID}`,
    ]);
  });

  it('exits non-zero when the status read back disagrees', () => {
    serve({
      BoardItem: [{ data: boardItem() }],
      SetBoardStatus: [{ data: setStatus() }],
      BoardItemStatus: [{ data: readBack('Backlog') }],
    });

    const result = run([String(ISSUE), 'Done']);

    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe(
      `✖ #${ISSUE} was set to Done, but its status reads back as Backlog\n`,
    );
  });

  it('adds an issue missing from the board before moving it', () => {
    serve({
      BoardItem: [
        {
          data: boardItem({
            items: [{ id: 'PVTI_elsewhere', projectId: OTHER_PROJECT_ID }],
          }),
        },
      ],
      AddBoardItem: [{ data: addItem() }],
      SetBoardStatus: [{ data: setStatus() }],
      BoardItemStatus: [{ data: readBack('In review') }],
    });

    const result = run([String(ISSUE), 'in review']);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(`#${ISSUE} is In review on Church System\n`);
    expect(ghCalls()).toEqual([
      `api graphql BoardItem owner={owner} repo={repo} number=${ISSUE}`,
      `api graphql AddBoardItem project=${PROJECT_ID} content=${ISSUE_ID}`,
      `api graphql SetBoardStatus project=${PROJECT_ID} item=${ADDED_ITEM_ID} field=${FIELD_ID} option=${optionId('In review')}`,
      `api graphql BoardItemStatus item=${ADDED_ITEM_ID}`,
    ]);
  });

  it('refuses an unknown status, listing the board statuses', () => {
    serve({ BoardItem: [{ data: boardItem() }] });

    const result = run([String(ISSUE), 'Doing']);

    expect(result.status).toBe(1);
    expect(result.stderr).toBe(
      '✖ unknown status "Doing"; Church System has: Backlog, In progress, In review, Done\n',
    );
    expect(ghCalls()).toEqual([
      `api graphql BoardItem owner={owner} repo={repo} number=${ISSUE}`,
    ]);
  });

  it('fails with the last error once the retry budget is spent', () => {
    serve({ BoardItem: [{ stderr: SERVER_ERROR }] });

    const result = run([String(ISSUE), 'Done']);

    expect(result.status).toBe(1);
    expect(result.stderr).toBe(`✖ gh api graphql failed: ${SERVER_ERROR}\n`);
    // Waits of 1, 2, 4 … 128 ms, then the 45 ms left of the 300 ms budget.
    expect(ghCalls()).toHaveLength(10);
  });

  it('does not retry a failure that is neither a rate limit nor a 5xx', () => {
    serve({
      BoardItem: [
        { stderr: 'gh: Could not resolve to a Repository (HTTP 404)' },
      ],
    });

    const result = run([String(ISSUE), 'Done']);

    expect(result.status).toBe(1);
    expect(result.stderr).toBe(
      '✖ gh api graphql failed: gh: Could not resolve to a Repository (HTTP 404)\n',
    );
    expect(ghCalls()).toHaveLength(1);
  });

  it('prints the usage without a status', () => {
    const result = run([String(ISSUE)]);

    expect(result.status).toBe(1);
    expect(result.stderr).toBe(
      '✖ usage: bun run wrapper:board <issue> <status>\n',
    );
    expect(ghCalls()).toEqual([]);
  });
});
