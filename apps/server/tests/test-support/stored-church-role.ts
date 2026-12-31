import { type SQL, sql } from 'drizzle-orm';

/**
 * What the row of `member` was granted for the whole Church, straight from the
 * stored rows and not through the app's own conditions: `owner`, `admin`, or
 * `member` when nothing. For a select from `member`.
 */
export const storedChurchRole: SQL<string> = sql<string>`coalesce((
  select g.role from access_grant g
  where g.user_id = "member"."user_id"
    and g.church_id = "member"."organization_id"
    and g.ministry_id is null and g.role in ('owner', 'admin')
), 'member')`;
