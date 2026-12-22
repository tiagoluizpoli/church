import { describe, expect, it } from 'bun:test';
import {
  checkOpenApiUnchanged,
  checksOpenApiForBase,
} from '../../validation/openapi-unchanged';

const BASE = `openapi: 3.0.3
info:
  title: Church API
  version: 1.0.0
paths:
  /api/v1/people:
    get:
      operationId: listPeople
      responses:
        "200":
          description: Default Response
  /api/v1/events:
    get:
      operationId: listEvents
      responses:
        "200":
          description: Default Response
`;

/** listPeople answers 201 instead of 200. */
const PEOPLE_CHANGED = BASE.replace('"200"', '"201"');

/** A log whose table holds one row per entry, each row with its Change text and keys. */
const logWithRows = (
  ...rows: [string, string[]][]
) => `# Modules behaviour changes

## Key formats

| Key | Matches |
| --- | --- |
| \`api:<operationId>\` | the operation with that operationId |

## Log

| Change | Child | Reason | Explains |
| --- | --- | --- | --- |
${rows.map(([change, keys]) => `| ${change} | #1 | owner decided ([spec](https://example.com)) | ${keys.map((key) => `\`${key}\``).join('<br>')} |`).join('\n')}
`;

/** A log with one row, A change, that carries the keys. */
const logWith = (...keys: string[]) => logWithRows(['A change', keys]);

const UNLOGGED_PEOPLE = [
  'listPeople: the OpenAPI operation changed; log `api:listPeople` in docs/modules-behaviour-changes.md if the change is intended',
];

describe('checkOpenApiUnchanged', () => {
  it('passes identical documents', () => {
    expect(
      checkOpenApiUnchanged({
        base: BASE,
        head: BASE,
        log: logWith(),
        baseLog: null,
      }),
    ).toEqual([]);
  });

  it('fails an unexplained difference, naming the operation', () => {
    expect(
      checkOpenApiUnchanged({
        base: BASE,
        head: PEOPLE_CHANGED,
        log: logWith(),
        baseLog: null,
      }),
    ).toEqual(UNLOGGED_PEOPLE);
  });

  it('passes a difference explained by an api: key', () => {
    expect(
      checkOpenApiUnchanged({
        base: BASE,
        head: PEOPLE_CHANGED,
        log: logWith('journey:people.list', 'api:listPeople'),
        baseLog: null,
      }),
    ).toEqual([]);
  });

  it('does not let an api: key for an unchanged operation hide another difference', () => {
    expect(
      checkOpenApiUnchanged({
        base: BASE,
        head: PEOPLE_CHANGED,
        log: logWith('api:listEvents'),
        baseLog: null,
      }),
    ).toEqual(UNLOGGED_PEOPLE);
  });

  it('does not let an api: key the log held at the merge base explain a new difference', () => {
    expect(
      checkOpenApiUnchanged({
        base: BASE,
        head: PEOPLE_CHANGED,
        log: logWith('api:listPeople'),
        baseLog: logWith('api:listPeople'),
      }),
    ).toEqual(UNLOGGED_PEOPLE);
  });

  it('lets a new row explain an operation an earlier row already logged', () => {
    expect(
      checkOpenApiUnchanged({
        base: BASE,
        head: PEOPLE_CHANGED,
        log: logWithRows(
          ['An earlier change', ['api:listPeople']],
          ['A new change', ['api:listPeople']],
        ),
        baseLog: logWithRows(['An earlier change', ['api:listPeople']]),
      }),
    ).toEqual([]);
  });

  it('does not let an earlier row reworded, with no new row, explain a new difference', () => {
    expect(
      checkOpenApiUnchanged({
        base: BASE,
        head: PEOPLE_CHANGED,
        log: logWithRows(['An earlier change, reworded', ['api:listPeople']]),
        baseLog: logWithRows(['An earlier change', ['api:listPeople']]),
      }),
    ).toEqual(UNLOGGED_PEOPLE);
  });

  it('counts a key written twice in one row once', () => {
    expect(
      checkOpenApiUnchanged({
        base: BASE,
        head: PEOPLE_CHANGED,
        log: logWithRows([
          'An earlier change',
          ['api:listPeople', 'api:listPeople'],
        ]),
        baseLog: logWithRows(['An earlier change', ['api:listPeople']]),
      }),
    ).toEqual(UNLOGGED_PEOPLE);
  });

  it('passes a difference explained by an api: key added since the merge base', () => {
    expect(
      checkOpenApiUnchanged({
        base: BASE,
        head: PEOPLE_CHANGED,
        log: logWith('api:listEvents', 'api:listPeople'),
        baseLog: logWith('api:listEvents'),
      }),
    ).toEqual([]);
  });

  it('reads api: keys only from the log table, not the key-format examples', () => {
    const log = logWith().replace('api:<operationId>', 'api:listPeople');

    expect(
      checkOpenApiUnchanged({
        base: BASE,
        head: PEOPLE_CHANGED,
        log,
        baseLog: null,
      }),
    ).toHaveLength(1);
  });

  it('fails a difference outside every operation, naming the section', () => {
    expect(
      checkOpenApiUnchanged({
        base: BASE,
        head: BASE.replace('version: 1.0.0', 'version: 1.1.0'),
        log: logWith('api:listPeople'),
        baseLog: null,
      }),
    ).toEqual([
      'info: the OpenAPI document changed outside any operation; no api: key can explain it',
    ]);
  });

  it('fails documents that differ only in bytes, such as quoting', () => {
    expect(
      checkOpenApiUnchanged({
        base: BASE,
        head: BASE.replace('title: Church API', 'title: "Church API"'),
        log: logWith(),
        baseLog: null,
      }),
    ).toEqual([
      'the OpenAPI document is not byte-identical, though no operation or section differs',
    ]);
  });
});

describe('checksOpenApiForBase', () => {
  it('checks pull requests into develop-modules and spec branches, and runs outside one', () => {
    expect(checksOpenApiForBase({ baseRef: 'develop-modules' })).toBe(true);
    expect(checksOpenApiForBase({ baseRef: 'spec/1544-access-roles' })).toBe(
      true,
    );
    expect(checksOpenApiForBase({ baseRef: undefined })).toBe(true);
    expect(checksOpenApiForBase({ baseRef: '' })).toBe(true);
  });

  it('skips pull requests into other branches', () => {
    expect(checksOpenApiForBase({ baseRef: 'develop' })).toBe(false);
    expect(checksOpenApiForBase({ baseRef: 'master' })).toBe(false);
  });
});
