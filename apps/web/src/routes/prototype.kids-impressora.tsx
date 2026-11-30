// PROTOTYPE (wayfinder #1095): Virtual printer page, fake data, never merge.
import { createFileRoute } from '@tanstack/react-router';
import { VirtualPrinter } from '@/features/prototype-kids-setup/virtual-printer';

export const Route = createFileRoute('/prototype/kids-impressora')({
  validateSearch: (search: Record<string, unknown>): { ponto?: string } => ({
    ponto: typeof search.ponto === 'string' ? search.ponto : undefined,
  }),
  component: VirtualPrinter,
});
