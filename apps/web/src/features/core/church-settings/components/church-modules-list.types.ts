import type { OpenCycle } from '@/features/core/church-settings/components/church-module-cell.types';
import type { ChurchTerms } from '@/features/core/church-settings/components/church-modules-terms.types';
import type {
  AskedChange,
  BillsNow,
  ChangePayment,
} from '@/features/core/church-settings/components/module-change-window.types';
import type {
  ChurchModule,
  SetupProgress,
} from '@/features/core/church-settings/components/module-state-meaning.types';
import type { GetChurchModules200 } from '@/infrastructure/api/churchAPI.schemas';

export interface ModulesListProps {
  modules: ChurchModule[];
  memberRange: GetChurchModules200['memberRange'];
  /** Names the line that says why the prices are these. */
  reasonId: string;
  openCycles: OpenCycle[];
  terms: ChurchTerms;
  turnOnBlocked: boolean;
  seesBills: boolean;
  /** Null for who may not see them, and while unread. */
  bills: BillsNow | null;
  /** Null until a switch asks for a change. */
  asked: AskedChange | null;
  onAsked: (asked: AskedChange) => void;
  /** Billing's part of the asked change; null when no amount belongs to it. */
  payment: ChangePayment | null;
  /** What Início's setup steps still ask for. */
  setupProgress: SetupProgress;
  onModulesChanged: () => void;
}
