import type pg from 'pg';

/**
 * Runs one matrix case inside a transaction that is always rolled back, so an
 * allowed mutating call leaves the seeded graph exactly as it found it.
 *
 * The app reaches Postgres only through the `pg.Pool` behind `@church/db`'s
 * `db` (Better Auth included). For the length of the case that pool hands
 * out one pinned client already inside `BEGIN`:
 *
 * - a transaction the app opens becomes a savepoint, its `COMMIT` a release
 *   and its `ROLLBACK` a rollback to it, so the app's own all-or-nothing
 *   behaviour is kept;
 * - a statement outside a transaction that may write runs under a savepoint
 *   of its own, so a refused write (a unique violation the app maps to a
 *   409) cannot abort the case's transaction.
 *
 * Afterwards the outer transaction rolls back and the pool is restored.
 */
export interface RunRolledBackInput<T> {
  pool: pg.Pool;
  run: () => Promise<T>;
}

type QueryArguments = Parameters<pg.PoolClient['query']>;

const BEGIN = /^\s*begin\b/i;
const COMMIT = /^\s*commit\s*$/i;
const ROLLBACK = /^\s*rollback\s*$/i;
const READ_ONLY = /^\s*select\b/i;

function queryText(config: unknown): string {
  if (typeof config === 'string') return config;
  if (config && typeof config === 'object' && 'text' in config) {
    return String(config.text);
  }
  return '';
}

export async function runRolledBack<T>({
  pool,
  run,
}: RunRolledBackInput<T>): Promise<T> {
  const client = await pool.connect();
  const originalConnect = pool.connect;
  const originalQuery = pool.query;
  let savepoints = 0;
  const query = (...args: QueryArguments) =>
    (client.query as (...forwarded: QueryArguments) => Promise<unknown>)(
      ...args,
    );

  async function underSavepoint(args: QueryArguments): Promise<unknown> {
    savepoints += 1;
    const name = `matrix_statement_${savepoints}`;
    await client.query(`savepoint ${name}`);
    try {
      const result = await query(...args);
      await client.query(`release savepoint ${name}`);
      return result;
    } catch (error) {
      await client.query(`rollback to savepoint ${name}`);
      throw error;
    }
  }

  function transactionClient(): pg.PoolClient {
    savepoints += 1;
    const name = `matrix_transaction_${savepoints}`;
    const translate = (text: string): string | null => {
      if (BEGIN.test(text)) return `savepoint ${name}`;
      if (COMMIT.test(text)) return `release savepoint ${name}`;
      if (ROLLBACK.test(text)) return `rollback to savepoint ${name}`;
      return null;
    };
    return new Proxy(client, {
      get(target, property, receiver) {
        if (property === 'release') return () => {};
        if (property === 'query') {
          return (...args: QueryArguments) => {
            const translated = translate(queryText(args[0]));
            return translated === null
              ? query(...args)
              : client.query(translated);
          };
        }
        return Reflect.get(target, property, receiver);
      },
    });
  }

  await client.query('begin');
  pool.connect = (async () => transactionClient()) as typeof pool.connect;
  pool.query = ((...args: QueryArguments) =>
    READ_ONLY.test(queryText(args[0]))
      ? query(...args)
      : underSavepoint(args)) as typeof pool.query;
  try {
    return await run();
  } finally {
    pool.connect = originalConnect;
    pool.query = originalQuery;
    await client.query('rollback');
    client.release();
  }
}
