import { m } from '@church/i18n/messages';
import { toast } from 'sonner';
import { showUndoToast } from '@/shared/components/undo-toast';
import type { ShowAddedToastInput } from '@/shared/ministry-membership/show-added-toast.types';
import { isConflict } from '@/shared/utils/http-status';
import { adminApi } from '@/utils/api-instances';

/**
 * "X agora faz parte de Y." after an add, with Desfazer until the window the
 * add answered ends (#1443). A self-add gets the same toast, saying nobody
 * gets a notice instead of when, since the server tells no one.
 */
export function showAddedToast({ added, name, refresh }: ShowAddedToastInput) {
  const { ministry, notificationPending, undoWindow } = added;
  const message = notificationPending
    ? m.ministry_add_member_added({ name, ministry: ministry.name })
    : m.ministry_add_member_added_self({ ministry: ministry.name });
  const refused = notificationPending
    ? m.ministry_add_member_undo_refused({ name })
    : m.ministry_add_member_undo_refused_self();
  const undo = async () => {
    try {
      await adminApi.undoMinistryMemberAdd(ministry.id, added.membershipId, {
        undoKey: undoWindow.undoKey,
      });
    } catch (error) {
      toast.error(
        isConflict(error) ? refused : m.ministry_add_member_undo_failed(),
      );
    } finally {
      await refresh();
    }
  };
  showUndoToast({
    message,
    recipients: notificationPending ? [name] : [],
    endsAt: undoWindow.endsAt,
    onUndo: () => void undo(),
  });
}
