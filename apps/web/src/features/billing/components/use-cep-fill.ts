import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CepFill,
  CepFillStatus,
  UseCepFillInput,
} from './billing-profile.types';
import { lookupCep, normalizeCep } from '@/shared/church-settings/cep-client';

/** An address service that takes longer counts as down. */
const LOOKUP_LIMIT_MS = 8_000;

/** Looks a CEP up as soon as its 8 digits are typed; only the last one counts. */
export function useCepFill({ initialCep, onFound }: UseCepFillInput): CepFill {
  const [status, setStatus] = useState<CepFillStatus>('idle');
  const filledFor = useRef(normalizeCep(initialCep));
  const running = useRef<AbortController | null>(null);
  const stop = useCallback(() => {
    const stopped = running.current;
    running.current = null;
    stopped?.abort();
  }, []);
  useEffect(() => stop, [stop]);

  const lookup = async (cep: string) => {
    const controller = new AbortController();
    running.current = controller;
    const isLast = () => running.current === controller;
    const limit = setTimeout(() => controller.abort(), LOOKUP_LIMIT_MS);
    setStatus('loading');
    try {
      const found = await lookupCep({ cep, signal: controller.signal });
      if (!isLast()) return;
      if (!found) return setStatus('notFound');
      filledFor.current = cep;
      setStatus('filled');
      onFound(found);
    } catch {
      if (isLast()) setStatus('failed');
    } finally {
      clearTimeout(limit);
    }
  };

  const change = (typed: string) => {
    stop();
    setStatus('idle');
    const cep = normalizeCep(typed);
    if (cep && cep !== filledFor.current) void lookup(cep);
  };

  return { status, change };
}
