import type { UsualSetupBlock } from './usual-setup.utils.types';
import type { HeadcountGridCatalogItem } from '@/features/scheduling/components/headcount-grid/headcount-grid';

export interface UsualSetupBlockEditorProps {
  ministryId: string;
  blockId: string;
}

export interface UsualSetupBlockFormProps {
  ministryId: string;
  block: UsualSetupBlock;
  sectors: HeadcountGridCatalogItem[];
  roles: HeadcountGridCatalogItem[];
}

export interface SaveErrorMessageInput {
  error: unknown;
}

export interface SaveErrorBody {
  message?: string;
}

export interface MissingCatalogsProps {
  ministryId: string;
  hasSectors: boolean;
  hasRoles: boolean;
}
