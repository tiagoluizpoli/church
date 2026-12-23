import { isAxiosError } from 'axios';
import type { GetCallerCapabilities200 } from '@/infrastructure/api/churchAPI.schemas';
import { CALLER_CAPABILITIES_QUERY_KEY } from '@/shared/utils/caller-capabilities-query-key';
import { isModuleOff } from '@/shared/utils/module-state';
import type { SwitchableModule } from '@/shared/utils/module-state.types';
import { requestErrorCode } from '@/shared/utils/request-error-message';
import type {
  AccessInput,
  ModuleOffErrorInput,
} from '@/utils/module-off.types';

// shortcut: the refusal names no Module, so it is taken for Scheduling's; name it there once a second one can be off or locked.
const REFUSED_MODULE: SwitchableModule = 'scheduling';

const MODULE_OFF = 'MODULE_OFF';

const MODULE_LOCKED = 'MODULE_LOCKED';

/** The server refused because the Module is off in this Church (403 `MODULE_OFF`). */
export function isModuleOffError({ error }: ModuleOffErrorInput): boolean {
  return requestErrorCode({ error }) === MODULE_OFF;
}

/** The server refused a change because the Module is read-only in this Church (403 `MODULE_LOCKED`). */
export function isModuleLockedError({ error }: ModuleOffErrorInput): boolean {
  return requestErrorCode({ error }) === MODULE_LOCKED;
}

/** A refused download carries its JSON as a Blob: unpacks it when it says `MODULE_OFF`, and leaves any other as it came. */
export async function unpackRefusedFile({
  error,
}: ModuleOffErrorInput): Promise<void> {
  if (!isAxiosError(error) || !(error.response?.data instanceof Blob)) return;
  const { response } = error;
  try {
    const data: unknown = JSON.parse(await response.data.text());
    const isRefusal =
      typeof data === 'object' && data !== null && 'error' in data;
    if (isRefusal && data.error === MODULE_OFF) response.data = data;
  } catch {
    // Not JSON: the screen reads the file's refusal itself.
  }
}

/** The caller's access on screen, which is the Active Church's. */
function accessQuery({ queryClient }: AccessInput) {
  return queryClient.getQueryCache().find<GetCallerCapabilities200>({
    queryKey: CALLER_CAPABILITIES_QUERY_KEY,
    exact: false,
    type: 'active',
  });
}

/** Whether the screens already know the Module is off, so they are dropping its pages and sections. */
export function isKnownOff({ queryClient }: AccessInput): boolean {
  const modulesOn = accessQuery({ queryClient })?.state.data?.modulesOn;
  return isModuleOff({ module: REFUSED_MODULE, modulesOn });
}

/** Whether the screens already know the Module is locked, so they are hiding its change buttons. */
export function isKnownLocked({ queryClient }: AccessInput): boolean {
  const moduleLocks = accessQuery({ queryClient })?.state.data?.moduleLocks;
  return (
    moduleLocks?.some(
      ({ module, locked }) => module === REFUSED_MODULE && locked,
    ) ?? false
  );
}

let rereading: Promise<void> | null = null;

/**
 * Reads again what the person may do, once for every request refused together,
 * and not at all when the screens already know. Settles either way: a failed
 * read leaves the access as it was, and the caller shows the server's sentence.
 */
export async function rereadAccess({
  queryClient,
}: AccessInput): Promise<void> {
  const query = accessQuery({ queryClient });
  if (!query || isKnownOff({ queryClient })) return;
  rereading ??= query
    // A read already on its way may have left before the Module went off.
    .fetch({ ...query.options, retry: false }, { cancelRefetch: true })
    .then(
      () => undefined,
      () => undefined,
    )
    .finally(() => {
      rereading = null;
    });
  await rereading;
}
