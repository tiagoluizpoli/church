import { openNewTemplate } from '../_planning/helpers';
import { act, navigate } from '@/journey';

export const newTemplate = [
  navigate('/app/event-templates'),
  act('press Novo modelo', ({ page }) => openNewTemplate(page)),
];
