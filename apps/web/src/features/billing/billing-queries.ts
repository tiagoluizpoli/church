import {
  keepPreviousData,
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  NextBillQueryInput,
  ProRatedAmounts,
  UseBillingInput,
  UseBillPaymentInput,
  UseBillStatusInput,
  UseNextBillInput,
} from '@/features/billing/billing-queries.types';
import type {
  GetBillingProfile200,
  SaveBillingProfileBody,
} from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { requestErrorCode } from '@/shared/utils/request-error-message';
import { billingApi, churchSettingsApi } from '@/utils/api-instances';

export const BILLING_PROFILE_KEY = ['billing-profile'] as const;
/** Faturamento's current Bill and alerts. */
export const BILLING_KEY = ['billing'] as const;
/** Faturas anteriores, every page. */
export const BILLS_KEY = ['bills'] as const;
/** Pagar agora's instructions, per Bill. */
export const BILL_PAYMENT_KEY = ['bill-payment'] as const;
/** Whether a Bill is paid, asked while Pagar agora is open. */
const BILL_STATUS_KEY = ['bill-status'] as const;
/** Every next-Bill preview, whatever changes it was asked with. */
export const NEXT_BILL_KEY = ['next-bill'] as const;

/** How often an open Pagar agora asks our server whether the Bill is paid. */
const BILL_STATUS_POLL_MS = 5_000;
/** Ten minutes on screen; after that, one read each time the person returns. */
const BILL_STATUS_MAX_READS = 120;
/** A read that fails this many times more ends the asking. */
const BILL_STATUS_RETRIES = 2;

/** The one next-Bill preview read, for Módulos and Faturamento alike. */
function nextBillQuery({ churchId, changes }: NextBillQueryInput) {
  return {
    queryKey: [...NEXT_BILL_KEY, churchId, changes],
    queryFn: () => churchSettingsApi.previewNextBill({ changes }),
    meta: { showsOwnError: true },
  };
}

/** The Active Church's Billing Profile, or its prefill marked not saved. */
export function useBillingProfile() {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useQuery({
    queryKey: [...BILLING_PROFILE_KEY, churchId],
    queryFn: () => billingApi.getBillingProfile(),
    meta: { showsOwnError: true },
  });
}

/** This month's member count and Member Range, from the next Bill as the Modules stand. */
export function useMemberRange() {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useQuery({
    ...nextBillQuery({ churchId, changes: [] }),
    select: ({ memberCount, memberRange }) => ({ memberCount, memberRange }),
  });
}

/**
 * The next Bill as the Modules stand or as `changes` would leave them; the
 * previous answer stays on screen while the next one is asked.
 */
export function useNextBill({ changes, enabled }: UseNextBillInput) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useQuery({
    ...nextBillQuery({ churchId, changes }),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** This month's pro-rated amount of each Module that `changes` turn on. */
export function useProRatedAmounts({
  changes,
  enabled,
}: UseNextBillInput): ProRatedAmounts {
  const drafted = useNextBill({
    changes,
    enabled: enabled && changes.length > 0,
  });
  // Only an answer for these very changes: never the one left from before.
  const proRated: ProRatedAmounts = {};
  if (enabled && drafted.data && !drafted.isPlaceholderData) {
    for (const line of drafted.data.lines) {
      if (line.kind === 'pro-rated') {
        proRated[line.module] = line.amountCentavos;
      }
    }
  }
  return proRated;
}

/** This month's Bill, the payment method and the Member Range alerts. */
export function useBilling({ enabled = true }: UseBillingInput = {}) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useQuery({
    enabled,
    queryKey: [...BILLING_KEY, churchId],
    queryFn: () => billingApi.getBilling(),
    meta: { showsOwnError: true },
  });
}

/** The Bills before this month, latest first, a page at a time from the server. */
export function useBills() {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useInfiniteQuery({
    queryKey: [...BILLS_KEY, churchId],
    queryFn: ({ pageParam }) =>
      billingApi.listBills(pageParam ? { cursor: pageParam } : {}),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    meta: { showsOwnError: true },
  });
}

/**
 * Pagar agora's instructions, read each time the dialog opens: the server may
 * replace a charge whose boleto ran out.
 */
export function useBillPayment({ billId }: UseBillPaymentInput) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useQuery({
    queryKey: [...BILL_PAYMENT_KEY, churchId, billId],
    queryFn: () => billingApi.getBillPayment(billId),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    meta: { showsOwnError: true },
  });
}

/**
 * Whether the Bill is paid, for as long as Pagar agora is open: our own Bill,
 * never the provider. Asked again only while it is unpaid and the tab is
 * visible; a failure or the limit ends it.
 */
export function useBillStatus({ billId }: UseBillStatusInput) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useQuery({
    queryKey: [...BILL_STATUS_KEY, churchId, billId],
    queryFn: () => billingApi.getBillStatus(billId),
    refetchInterval: ({ state }) =>
      state.status !== 'error' &&
      state.data?.status === 'unpaid' &&
      state.dataUpdateCount < BILL_STATUS_MAX_READS
        ? BILL_STATUS_POLL_MS
        : false,
    refetchOnWindowFocus: ({ state }) => state.data?.status !== 'paid',
    staleTime: 0,
    gcTime: 0,
    retry: BILL_STATUS_RETRIES,
    meta: { showsOwnError: true },
  });
}

/**
 * Baixar nota fiscal: the provider's link, asked on each click. A mutation, so
 * it never enters the query cache; a refusal means the Bills have changed.
 */
export function useServiceInvoiceDownload() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (billId: string) =>
      billingApi.getServiceInvoiceDownload(billId),
    gcTime: 0,
    // With no network it fails and says so, instead of waiting for one.
    networkMode: 'always',
    onError: (error) => {
      const code = requestErrorCode({ error });
      if (code !== 'SERVICE_INVOICE_NOT_AVAILABLE') return;
      void queryClient.invalidateQueries({ queryKey: BILLING_KEY });
      void queryClient.invalidateQueries({ queryKey: BILLS_KEY });
    },
  });
}

/** Saves the whole Billing Profile; the answer is the profile as now read. */
export function useSaveBillingProfile() {
  const queryClient = useQueryClient();
  const churchId = useCallerCapabilitiesScope()?.churchId;
  const queryKey = [...BILLING_PROFILE_KEY, churchId];
  return useMutation({
    mutationFn: (body: SaveBillingProfileBody) =>
      billingApi.saveBillingProfile(body),
    onSuccess: (answer) => {
      queryClient.setQueryData<GetBillingProfile200>(queryKey, answer);
      // A first save makes unpaid Bills with no payer payable (Q3).
      void queryClient.invalidateQueries({ queryKey: BILLING_KEY });
      void queryClient.invalidateQueries({ queryKey: BILLS_KEY });
    },
  });
}

/** What a Pix Automático start or cancel changes: the state, the Bills and their charges. */
function readBillsAgain(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: BILLING_KEY });
  void queryClient.invalidateQueries({ queryKey: BILLS_KEY });
  void queryClient.invalidateQueries({ queryKey: BILL_PAYMENT_KEY });
}

/**
 * "Pagar e ativar": the QR code of the Pix Automático authorization whose
 * first payment is the unpaid Bill. Faturamento is read again once it answers
 * (its dialog may already be closed) and again once the dialog closes.
 */
export function useStartPixAutomatic() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => billingApi.startPixAutomatic(),
    onSuccess: () => readBillsAgain(queryClient),
  });
}

/** "Desativar": future Bills go back to Pix or boleto. */
export function useCancelPixAutomatic() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => billingApi.cancelPixAutomatic(),
    onSettled: () => readBillsAgain(queryClient),
  });
}

/** Faturamento read again: a closed Pagar e ativar may have changed it. */
export function useReadBillsAgain() {
  const queryClient = useQueryClient();
  return () => readBillsAgain(queryClient);
}
