import type { LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';

/** The export test apps' Typst render limit: room for a full gate's load, unlike production's. */
export const TEST_RENDER_TIMEOUT_MS = 60_000;

/** The response's PDF bytes, once it is a PDF: a failed render fails here with the server's error. */
export function pdfPayload(response: LightMyRequestResponse): Buffer {
  const failure = `expected a PDF, got ${response.statusCode}: ${response.body}`;
  expect(response.statusCode, failure).toBe(200);
  expect(response.headers['content-type'], failure).toBe('application/pdf');
  return response.rawPayload;
}
