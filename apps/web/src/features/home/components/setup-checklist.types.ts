import type { GetSetupProgress200 } from '@/infrastructure/api/churchAPI.schemas';

export interface SetupChecklistProps {
  progress: GetSetupProgress200;
}

export interface SetupStep {
  done: boolean;
  label: string;
  /** The owning page; Home never opens its dialogs. */
  href: string;
}
