import { m } from '@church/i18n/messages';
import { toast } from 'sonner';
import type { ShowAddedToastInput } from '@/features/ministries/show-added-toast.types';
import { showUndoToast } from '@/shared/components/undo-toast';
import { isConflict } from '@/shared/utils/http-status';
import { adminApi } from '@/utils/api-instances';

/**
 * "X agora faz parte de Y." after adding someone else to a Ministry, with
 * Desfazer until the window the add answered ends (#1443). A self-add has no
 * window and keeps its own toast at the dialog.
 */
export function showAddedToast({ added, name, refresh }: ShowAddedToastInput) {
  const message = m.ministry_add_member_added({
    name,
    ministry: added.ministry.name,
  });
  const window = added.undoWindow;
  if (!window) {
    toast.success(message);
    return;
  }
  const undo = async () => {
    try {
      await adminApi.undoMinistryMemberAdd(
        added.ministry.id,
        added.membershipId,
        { undoKey: window.undoKey },
      );
    } catch (error) {
      toast.error(
        isConflict(error)
          ? m.ministry_add_member_undo_refused({ name })
          : m.ministry_add_member_undo_failed(),
      );
    } finally {
      await refresh();
    }
  };
  showUndoToast({
    message,
    recipients: [name],
    endsAt: window.endsAt,
    onUndo: () => void undo(),
  });
}
