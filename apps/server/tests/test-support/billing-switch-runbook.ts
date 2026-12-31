import { readFileSync } from 'node:fs';

const RUNBOOK = new URL(
  '../../../../docs/operations/billing-switch.md',
  import.meta.url,
);

/** The SQL of the billing-switch runbook's section whose heading is `heading`. */
export function runbookQuery(heading: string): string {
  const section = readFileSync(RUNBOOK, 'utf8')
    .split(/^## /m)
    .find((text) => text.startsWith(heading));
  const query = section?.match(/```sql\n([\s\S]*?)```/)?.[1];
  if (!query) throw new Error(`The runbook has no query under "${heading}"`);
  return query;
}
