import { z } from 'zod';
import { churchOnlyWarningSearchSchema } from '@/shared/utils/church-only-warning';
import { removedFromSearchSchema } from '@/shared/utils/membership-removal';
import { ministryInvitationResultSearchSchema } from '@/shared/utils/ministry-invitation-result';

const HOME_NOTICE_STORAGE_KEY = 'church-home-notice';

/** What Home announces once on arrival: a removal, a denial or an invitation result. */
export const homeNoticeSchema = removedFromSearchSchema
  .extend(churchOnlyWarningSearchSchema.shape)
  .extend(ministryInvitationResultSearchSchema.shape)
  .extend({
    accessDenied: z.boolean().optional(),
  });

export type HomeNotice = z.infer<typeof homeNoticeSchema>;

/**
 * Leaves a notice for Home's next arrival. It travels outside the URL, so a
 * link can neither make Home name a Church nor bring a notice back on reload.
 */
export function leaveHomeNotice(notice: HomeNotice): void {
  try {
    const left = { ...takeHomeNotice(), ...notice };
    window.sessionStorage.setItem(
      HOME_NOTICE_STORAGE_KEY,
      JSON.stringify(left),
    );
  } catch {
    // Storage off: Home simply arrives without the notice.
  }
}

/** The notice left for Home, once: reading it removes it. */
export function takeHomeNotice(): HomeNotice | undefined {
  try {
    const raw = window.sessionStorage.getItem(HOME_NOTICE_STORAGE_KEY);
    window.sessionStorage.removeItem(HOME_NOTICE_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = homeNoticeSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
