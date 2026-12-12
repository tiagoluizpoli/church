import { tryRunLock } from '@/run-lock';

const HOLD_MS = 1_500;

/** One of several runs taking the same lock at once: prints whether it won, then holds it. */
const [file, run] = process.argv.slice(2) as [string, string];
console.log(tryRunLock({ run, file }) ? 'lost' : 'won');
await Bun.sleep(HOLD_MS);
