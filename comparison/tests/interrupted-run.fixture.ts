import { appendFileSync } from 'node:fs';
import { withCleanup } from '@/distribute';

/** A run that never ends on its own: the test interrupts it. */
const marker = process.argv[2] as string;
await withCleanup({
  cleanup: async () => {
    appendFileSync(marker, 'released\n');
  },
  body: async () => {
    appendFileSync(marker, 'running\n');
    await Bun.sleep(60_000);
  },
});
