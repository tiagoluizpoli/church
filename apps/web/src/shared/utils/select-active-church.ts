import type { SelectActiveChurch200 } from '@/infrastructure/api/churchAPI.schemas';
import { isNotFound } from '@/shared/utils/http-status';
import type { SelectChurchInput } from '@/shared/utils/select-active-church.types';
import { activeChurchApi } from '@/utils/api-instances';

/**
 * Makes a Church the Active Church. When the caller's Membership there has
 * just ended (404) and exactly one Church is left, that one becomes active, so
 * they are not stopped; with several or none left the refusal stands.
 */
export async function selectActiveChurch({
  churchId,
}: SelectChurchInput): Promise<SelectActiveChurch200> {
  try {
    return await activeChurchApi.selectActiveChurch({ churchId });
  } catch (error) {
    if (!isNotFound(error)) throw error;
    const { churches } = await activeChurchApi.listActiveChurchOptions();
    const [only, ...others] = churches;
    if (!only || others.length > 0) throw error;
    return activeChurchApi.selectActiveChurch({ churchId: only.churchId });
  }
}
