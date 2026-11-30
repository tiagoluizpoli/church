// PROTOTYPE (wayfinder #1094): throwaway volunteer and leader screens, fake data, never merge.
import { createFileRoute } from '@tanstack/react-router';
import { TeamPrototype } from '@/features/prototype-kids-team/prototype';

export interface TeamPrototypeSearch {
  tela: string;
  v: 'A' | 'B' | 'C';
}

export const Route = createFileRoute('/prototype/kids-equipe')({
  validateSearch: (search: Record<string, unknown>): TeamPrototypeSearch => ({
    tela: typeof search.tela === 'string' ? search.tela : 'sala-inicio',
    v: search.v === 'B' || search.v === 'C' ? search.v : 'A',
  }),
  component: TeamPrototype,
});
