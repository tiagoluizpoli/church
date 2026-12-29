import type { WebLinkInput } from './web-link.types';

/**
 * Names the link's Church, so a reader of several Churches lands on the right
 * one. The web app reads it (`CROSS_CHURCH_LINK_SEARCH_PARAM`): keep them equal.
 */
const CHURCH_SEARCH_PARAM = 'church';

/** The one place a deep link into the web app is built from its base URL. */
export function webLink({ baseUrl, path, churchId }: WebLinkInput): string {
  const base = baseUrl.replace(/\/+$/, '');
  if (churchId === null) return `${base}${path}`;
  const hashAt = path.indexOf('#');
  const page = hashAt === -1 ? path : path.slice(0, hashAt);
  const hash = path.slice(page.length);
  const separator = page.includes('?') ? '&' : '?';
  return `${base}${page}${separator}${CHURCH_SEARCH_PARAM}=${churchId}${hash}`;
}
