import { graphql } from './gh';

/**
 * `bun run wrapper:board <issue> <status>` (#1291): moves an issue on the
 * Church System board and reads that one item's status back.
 *
 * - The board, its Status field and the field's options are looked up by
 *   name among the repository owner's projects; no id is hard-coded.
 * - An issue that is not on the board yet is added to it first.
 * - An unknown status is refused, listing the board's statuses.
 * - It fails when the status read back differs from the one set.
 *
 * Every call goes through the shared `gh` helper, which outlasts GitHub's
 * secondary rate limit. Projects v2 has no REST API, so this is GraphQL.
 */

const USAGE = 'usage: bun run wrapper:board <issue> <status>';
const BOARD = 'Church System';
const STATUS_FIELD = 'Status';
/** Enough for every board of the owner and every board an issue is on. */
const PAGE = 100;

const BOARD_ITEM = `query BoardItem($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    issue(number: $number) {
      id
      projectItems(first: ${PAGE}) { nodes { id project { id } } }
    }
    owner {
      ... on ProjectV2Owner {
        projectsV2(first: ${PAGE}) {
          nodes {
            id
            title
            field(name: "${STATUS_FIELD}") {
              ... on ProjectV2SingleSelectField { id name options { id name } }
            }
          }
        }
      }
    }
  }
}`;

const ADD_BOARD_ITEM = `mutation AddBoardItem($project: ID!, $content: ID!) {
  addProjectV2ItemById(input: { projectId: $project, contentId: $content }) {
    item { id }
  }
}`;

const SET_BOARD_STATUS = `mutation SetBoardStatus($project: ID!, $item: ID!, $field: ID!, $option: String!) {
  updateProjectV2ItemFieldValue(
    input: {
      projectId: $project
      itemId: $item
      fieldId: $field
      value: { singleSelectOptionId: $option }
    }
  ) {
    projectV2Item { id }
  }
}`;

const BOARD_ITEM_STATUS = `query BoardItemStatus($item: ID!) {
  node(id: $item) {
    ... on ProjectV2Item {
      fieldValueByName(name: "${STATUS_FIELD}") {
        ... on ProjectV2ItemFieldSingleSelectValue { name optionId }
      }
    }
  }
}`;

interface FailInput {
  message: string;
}

function fail({ message }: FailInput): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

interface PathInput {
  value: unknown;
  path: string[];
}

/** `value[path[0]][path[1]]…`, or undefined where a step is missing. */
function at({ value, path }: PathInput): unknown {
  let current = value;
  for (const key of path) {
    if (!isObject(current)) return undefined;
    current = current[key];
  }
  return current;
}

interface StringAtInput extends PathInput {
  what: string;
}

function stringAt({ value, path, what }: StringAtInput): string {
  const found = at({ value, path });
  if (typeof found !== 'string') {
    throw new Error(`gh api graphql: the response lacks ${what}`);
  }
  return found;
}

function nodesAt({ value, path }: PathInput): Json[] {
  const nodes = at({ value, path: [...path, 'nodes'] });
  return Array.isArray(nodes) ? nodes.filter(isObject) : [];
}

interface Arguments {
  issue: number;
  status: string;
}

interface ParseInput {
  argv: string[];
}

function parseArguments({ argv }: ParseInput): Arguments {
  const [first, status, ...rest] = argv;
  const issue = Number(first);
  if (!Number.isInteger(issue) || issue <= 0 || !status || rest.length > 0) {
    fail({ message: USAGE });
  }
  return { issue, status };
}

interface Option {
  id: string;
  name: string;
}

interface Board {
  projectId: string;
  fieldId: string;
  options: Option[];
  issueId: string;
  /** The issue's item on this board, if it has one. */
  itemId?: string;
}

interface IssueInput {
  issue: number;
}

function readBoard({ issue }: IssueInput): Board {
  const data = graphql({
    query: BOARD_ITEM,
    fields: { owner: '{owner}', repo: '{repo}', number: issue },
  });
  const issueNode = at({ value: data, path: ['repository', 'issue'] });
  if (!isObject(issueNode)) fail({ message: `issue #${issue} not found` });
  const issueId = stringAt({
    value: issueNode,
    path: ['id'],
    what: 'the issue id',
  });
  const projects = nodesAt({
    value: data,
    path: ['repository', 'owner', 'projectsV2'],
  });
  const project = projects.find(({ title }) => title === BOARD);
  if (project === undefined) {
    fail({ message: `the repository owner has no project named ${BOARD}` });
  }
  const projectId = stringAt({
    value: project,
    path: ['id'],
    what: 'the project id',
  });
  const field = project.field;
  if (!isObject(field) || !Array.isArray(field.options)) {
    fail({ message: `${BOARD} has no single-select ${STATUS_FIELD} field` });
  }
  const fieldId = stringAt({
    value: field,
    path: ['id'],
    what: 'the field id',
  });
  const options = field.options.filter(isObject).map((option) => ({
    id: stringAt({ value: option, path: ['id'], what: 'an option id' }),
    name: stringAt({ value: option, path: ['name'], what: 'an option name' }),
  }));
  const item = nodesAt({ value: issueNode, path: ['projectItems'] }).find(
    (node) => at({ value: node, path: ['project', 'id'] }) === projectId,
  );
  const itemId =
    item === undefined
      ? undefined
      : stringAt({ value: item, path: ['id'], what: 'the item id' });
  return { projectId, fieldId, options, issueId, itemId };
}

interface StatusInput {
  options: Option[];
  status: string;
}

/** The board's option named `status`, ignoring case; refuses any other name. */
function findOption({ options, status }: StatusInput): Option {
  const wanted = status.toLowerCase();
  const option = options.find(({ name }) => name.toLowerCase() === wanted);
  if (option === undefined) {
    const names = options.map(({ name }) => name).join(', ');
    fail({ message: `unknown status "${status}"; ${BOARD} has: ${names}` });
  }
  return option;
}

interface BoardInput {
  board: Board;
}

function boardItemId({ board }: BoardInput): string {
  if (board.itemId !== undefined) return board.itemId;
  const data = graphql({
    query: ADD_BOARD_ITEM,
    rawFields: { project: board.projectId, content: board.issueId },
  });
  return stringAt({
    value: data,
    path: ['addProjectV2ItemById', 'item', 'id'],
    what: 'the added item id',
  });
}

interface ItemInput {
  itemId: string;
}

function readStatus({ itemId }: ItemInput): string | undefined {
  const data = graphql({
    query: BOARD_ITEM_STATUS,
    rawFields: { item: itemId },
  });
  const name = at({ value: data, path: ['node', 'fieldValueByName', 'name'] });
  return typeof name === 'string' ? name : undefined;
}

function main(): void {
  const { issue, status } = parseArguments({ argv: process.argv.slice(2) });
  const board = readBoard({ issue });
  const option = findOption({ options: board.options, status });
  const itemId = boardItemId({ board });
  graphql({
    query: SET_BOARD_STATUS,
    rawFields: {
      project: board.projectId,
      item: itemId,
      field: board.fieldId,
      option: option.id,
    },
  });
  const readBack = readStatus({ itemId });
  if (readBack !== option.name) {
    fail({
      message: `#${issue} was set to ${option.name}, but its status reads back as ${readBack ?? 'empty'}`,
    });
  }
  console.log(`#${issue} is ${option.name} on ${BOARD}`);
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  fail({ message });
}
