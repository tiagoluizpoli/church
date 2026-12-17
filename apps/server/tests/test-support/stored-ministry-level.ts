import { type SQL, sql } from 'drizzle-orm';

/**
 * What the row of `ministry_membership` stands for, straight from the stored
 * rows and not through the app's own conditions: `leader` when its person has
 * the grant for that Ministry, whatever the membership's status, so a grant
 * left behind shows. For a select from `ministry_membership`.
 */
export const storedMinistryLevel: SQL<string> = sql<string>`coalesce((
  select 'leader' from access_grant g
  join volunteer holder on holder.user_id = g.user_id
    and holder.church_id = g.church_id
  where holder.id = "ministry_membership"."volunteer_id"
    and g.church_id = "ministry_membership"."church_id"
    and g.ministry_id = "ministry_membership"."ministry_id"
    and g.role = 'ministry-leader'
), 'volunteer')`;
