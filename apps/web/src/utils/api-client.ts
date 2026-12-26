import { env } from '@church/env/web';
import { now } from '@lunalabs/time';
import type { AxiosRequestConfig } from 'axios';
import axios, { isAxiosError } from 'axios';
import { recordServerDate } from '@/shared/utils/server-clock';
import { queryClient } from '@/utils/api';
import {
  isKnownLocked,
  isKnownOff,
  isModuleLockedError,
  isModuleOffError,
  rereadAccess,
  unpackRefusedFile,
} from '@/utils/module-off';

const instance = axios.create({
  baseURL: env.VITE_SERVER_URL,
  withCredentials: true,
});

// W3C traceparent field sizes.
const TRACE_ID_BYTES = 16;
const SPAN_ID_BYTES = 8;

interface RandomHexInput {
  bytes: number;
}

function randomHex({ bytes }: RandomHexInput): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

// A fresh W3C trace per call: the server takes its trace id as the request id.
// shortcut: an all-zero id (odds 2^-128) is invalid and the server mints its own.
instance.interceptors.request.use((config) => {
  const traceId = randomHex({ bytes: TRACE_ID_BYTES });
  const spanId = randomHex({ bytes: SPAN_ID_BYTES });
  config.headers.set('traceparent', `00-${traceId}-${spanId}-01`);
  return config;
});

// The server's clock, for deadlines it sets (the undo window) on a device whose clock is wrong.
instance.interceptors.response.use((response) => {
  recordServerDate({
    header: response.headers.date as string | undefined,
    receivedAt: now(),
  });
  return response;
});

const SAFE_METHOD = 'get';

// A Module that went off under an open page: the access is read again before the
// refusal reaches the screen, so the page is gone before it could show an error.
instance.interceptors.response.use(undefined, async (error: unknown) => {
  await unpackRefusedFile({ error });
  // Locked, the page stays: the rules are read again once, so its change
  // buttons go, and the save's refusal reaches it.
  if (isModuleLockedError({ error })) {
    if (!isKnownLocked({ queryClient })) await rereadAccess({ queryClient });
    throw error;
  }
  if (!isModuleOffError({ error })) throw error;
  await rereadAccess({ queryClient });
  const isSave =
    isAxiosError(error) && error.config?.method?.toLowerCase() !== SAFE_METHOD;
  // Nobody is left to hear about a save: its callbacks would still show an error.
  if (isSave && isKnownOff({ queryClient }))
    return new Promise<never>(() => {});
  throw error;
});

export const apiClient = <T>(config: AxiosRequestConfig): Promise<T> => {
  return instance.request<T>(config).then((res) => res.data);
};
