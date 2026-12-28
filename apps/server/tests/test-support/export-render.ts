import type { LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';

/** The export test apps' Typst render limit: room for a full gate's load, unlike production's. */
export const TEST_RENDER_TIMEOUT_MS = 60_000;

/**
 * For a test that renders one card image after another, each a compile of the
 * whole document. Measured alone on 8 cores (#2073): the largest takes 26 s
 * (seeding 6 s, 7 image renders 18 s, the PDF 3 s), and the file runs 3.4
 * times slower in the whole lane on a small machine, past the 30 s default.
 */
export const CARD_IMAGES_TEST_TIMEOUT_MS = 120_000;

/** The response's PDF bytes, once it is a PDF: a failed render fails here with the server's error. */
export function pdfPayload(response: LightMyRequestResponse): Buffer {
  const failure = `expected a PDF, got ${response.statusCode}: ${response.body}`;
  expect(response.statusCode, failure).toBe(200);
  expect(response.headers['content-type'], failure).toBe('application/pdf');
  return response.rawPayload;
}
