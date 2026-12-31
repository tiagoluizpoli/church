import type { FoldNameInput } from './fold-name.types';

/**
 * Lowercase without accents, so "jose" finds "José": the web's rule, and the one
 * `searchMatches` applies to a column in SQL.
 */
export function foldName({ value }: FoldNameInput): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase();
}
