import type { CHURCH_ROLES } from '@/features/core/people/components/access-roles';
import type {
  GetPerson200,
  GetPerson200ChurchAccess,
  GetPerson200ChurchAccessOwnershipTransferPending,
  GetPerson200MinistriesItem,
} from '@/infrastructure/api/churchAPI.schemas';

/** A Church-wide role another person can give. */
export type ChurchRole = keyof typeof CHURCH_ROLES;

export interface PersonNameInput {
  name: string;
}

export interface ChurchRoleCopy {
  name: () => string;
  /** The Module the role belongs to. */
  module: () => string;
  /** What it allows, in one line. */
  allows: () => string;
  /** What ends when somebody else takes it away. */
  taken: (input: PersonNameInput) => string;
  /** What ends when its holder drops it, and who can give it back. */
  dropped: () => string;
}

/** A line of the tab: the Church, or one Ministry the person belongs to. */
export interface AccessPlace {
  id: string;
  name: string;
  /** Left out for the Church's line. */
  card?: GetPerson200MinistriesItem;
}

export interface PersonAccessPanelProps {
  person: GetPerson200;
  access: GetPerson200ChurchAccess;
}

export interface ChurchRoleReasonInput extends PersonAccessPanelProps {
  role: ChurchRole;
}

export interface AccessRoleChipProps {
  label: string;
  /** Left out when the viewer can't take the role away. */
  removal?: {
    /** The button's name for a screen reader. */
    name: string;
    /** Your own role: the button reads Largar instead of ×. */
    isOwn: boolean;
    onRemove: () => void;
  };
}

/** The dialog the tab has open; it stays after a close, so the dialog can animate out. */
export type AccessDialog =
  | {
      kind: 'give';
      /** A new id each time, so every opening starts clean. */
      opening: string;
    }
  | { kind: 'take'; role: ChurchRole }
  | { kind: 'transfer'; waitHours: number; opening: string }
  | { kind: 'level'; card: GetPerson200MinistriesItem };

/** Faturamento opens it too, for a holder who can't open their own page: it needs only these. */
export interface TakeRoleDialogProps {
  person: Pick<GetPerson200, 'id' | 'name'>;
  access: Pick<GetPerson200ChurchAccess, 'isSelf' | 'isOwner'>;
  role: ChurchRole;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export interface TransferOwnershipDialogProps extends PersonAccessPanelProps {
  /** How long the server would wait if it started now. */
  waitHours: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export interface TransferChangesProps {
  who: string;
  changes: string[];
}

export interface PendingOwnershipTransferProps {
  /** Whose tab it is on. */
  memberId: string;
  /** The reader is the one who receives it. */
  isReceiver: boolean;
  transfer: NonNullable<GetPerson200ChurchAccessOwnershipTransferPending>;
  /** Told at the press: the button goes away once it is cancelled. */
  onCancel: () => void;
}

export interface GiveRoleDialogProps extends PersonAccessPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Líder do ministério goes on in the change-level dialog. */
  onLead: (card: GetPerson200MinistriesItem) => void;
}

export interface LeaderAllowsInput {
  /** Scheduling is off in the Church: no word on schedules. */
  schedulingOff: boolean;
}

export interface RoleOptionsInput
  extends PersonAccessPanelProps,
    LeaderAllowsInput {}

export interface ChurchRoleAllowsInput
  extends Pick<GetPerson200ChurchAccess, 'roles'> {
  role: string;
}

/** A role that has a known date, with that date as shown. */
export interface DatedRole {
  name: string;
  date: string;
}

/** A role the person holds, with what it allows. */
export interface HeldRoleLine {
  name: string;
  allows: string;
}

/** A role the dialog lists; `reason` says why it can't be given, and disables it. */
export interface RoleOption {
  id: ChurchRole | 'leader';
  name: string;
  module: string;
  allows: string;
  reason?: string;
}

export interface RoleOptionCardProps {
  option: RoleOption;
  /** The person's page, for the pointer to "Adicionar a um ministério". */
  addToMinistryOf?: string;
}

export interface PlaceChoiceProps {
  ministries: GetPerson200MinistriesItem[];
  value: string;
  onChange: (ministryId: string) => void;
}
