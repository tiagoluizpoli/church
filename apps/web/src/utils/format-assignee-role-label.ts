import { m } from '@church/i18n/messages';
import type {
  AssigneeRoleLabel,
  FormatAssigneeRoleLabelInput,
} from '@/utils/format-assignee-role-label.types';

export type {
  AssigneeMembership,
  AssigneeRoleLabel,
  FormatAssigneeRoleLabelInput,
  MinistryAccessLevel,
} from '@/utils/format-assignee-role-label.types';

/** Maps a volunteer's ministry access level to the badge label shown next to their name: never a bare "Líder", which reads as a Role. */
export function formatAssigneeRoleLabel({
  membership,
}: FormatAssigneeRoleLabelInput): AssigneeRoleLabel | undefined {
  return membership?.ministryAccessLevel === 'leader'
    ? m.ministry_access_level_leader()
    : undefined;
}
