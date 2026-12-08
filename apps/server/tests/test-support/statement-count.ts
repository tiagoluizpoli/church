import type { FastifyInstance, InjectOptions } from 'fastify';
import pg from 'pg';
import { vi } from 'vitest';

export interface CountStatementsOfInput<TResult> {
  work: () => Promise<TResult>;
}

export interface CountedWork<TResult> {
  result: TResult;
  statements: number;
}

/**
 * Runs `work` and counts the SQL statements the pg driver ran meanwhile,
 * transaction control included. Each is one sequential round trip to Postgres.
 */
export async function countStatementsOf<TResult>({
  work,
}: CountStatementsOfInput<TResult>): Promise<CountedWork<TResult>> {
  const queries = vi.spyOn(pg.Client.prototype, 'query');
  try {
    const result = await work();
    return { result, statements: queries.mock.calls.length };
  } finally {
    queries.mockRestore();
  }
}

export interface CountStatementsInput {
  app: Pick<FastifyInstance, 'inject'>;
  request: InjectOptions;
}

/**
 * Runs one HTTP request and counts the SQL statements the pg driver ran for it,
 * transaction control included. Storage and authorization stay real.
 */
export async function countStatements({ app, request }: CountStatementsInput) {
  const { result: response, statements } = await countStatementsOf({
    work: () => app.inject(request),
  });
  return { response, statements };
}

export interface CompareStatementCountsInput {
  app: Pick<FastifyInstance, 'inject'>;
  requests: readonly InjectOptions[];
  /** Adds data between the two runs; its statements are not counted. */
  grow: () => Promise<void>;
}

/**
 * Counts every request on the data as seeded (`small`), grows the data, then
 * counts them again (`large`). Both lists follow the order of `requests`.
 */
export async function compareStatementCounts({
  app,
  requests,
  grow,
}: CompareStatementCountsInput) {
  const countEach = async () => {
    const counted: Awaited<ReturnType<typeof countStatements>>[] = [];
    // One at a time: concurrent requests would share one spy.
    for (const request of requests) {
      const result = await countStatements({ app, request });
      counted.push(result);
    }
    return counted;
  };
  const small = await countEach();
  await grow();
  const large = await countEach();
  return { small, large };
}
