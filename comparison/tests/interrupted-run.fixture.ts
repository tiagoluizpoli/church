import { appendFileSync } from 'node:fs';
import { withCleanup } from '@/distribute';

const CLEANUP_MS = 1_000;

/**
 * A run the test interrupts: `body` never ends on its own, or with `ending`
 * it ends at once and its cleanup takes a second (the test signals then).
 */
const [marker, mode] = process.argv.slice(2) as [string, string?];
const ending = mode === 'ending';
await withCleanup({
  cleanup: async () => {
    appendFileSync(marker, 'cleaning\n');
    if (ending) await Bun.sleep(CLEANUP_MS);
    appendFileSync(marker, 'released\n');
  },
  body: async () => {
    appendFileSync(marker, 'running\n');
    if (!ending) await Bun.sleep(60_000);
  },
});
