// PROTOTYPE (wayfinder #1095): throwaway Kids setup area, fake data, never merge.
import { createFileRoute } from '@tanstack/react-router';
import { KidsArea } from '@/features/prototype-kids-setup/kids-area';
import type { KidsSearch } from '@/features/prototype-kids-setup/kit';

export const Route = createFileRoute('/app/_active-church/kids')({
  validateSearch: (search: Record<string, unknown>): KidsSearch => ({
    v: search.v === 'B' || search.v === 'C' ? search.v : 'A',
    f: search.f === 'pagina' ? 'pagina' : 'dialogo',
    tela: typeof search.tela === 'string' ? search.tela : 'inicio',
    id: typeof search.id === 'string' ? search.id : undefined,
  }),
  component: KidsArea,
});
