/**
 * `bun run test:integration`: the whole suite, or nothing. Extra arguments
 * would reach only the last command of the chain, so a named file would run
 * every other suite on the shared database (#1938).
 */
if (process.argv.length > 2) {
  console.error(
    [
      `test:integration runs the whole suite and takes no arguments: ${process.argv.slice(2).join(' ')}`,
      'Nothing was run. For one file:',
      '  bunx turbo -F <package> test:integration --only -- <test path>',
      '(the path is relative to that package).',
    ].join('\n'),
  );
  process.exit(1);
}

const { exitCode } = Bun.spawnSync(
  [process.execPath, 'run', 'test:integration:all'],
  { stdio: ['inherit', 'inherit', 'inherit'] },
);
// null when a signal killed the suite, and exit(null) is 0.
process.exit(exitCode ?? 1);
