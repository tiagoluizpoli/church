import type { SwitchableModule } from '@/shared/utils/module-state.types';

export interface ModuleOffScreenProps {
  module: SwitchableModule;
  /** In a section of a page that keeps its own title, such as a tab; by default, the whole page. */
  placement?: 'page' | 'section';
}
