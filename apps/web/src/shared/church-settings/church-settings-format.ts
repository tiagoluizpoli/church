import type {
  AddressSummaryInput,
  FormatCnpjInput,
} from '@/shared/church-settings/church-settings-format.types';

/** `11222333000181` as `11.222.333/0001-81`. */
export function formatCnpj({ digits }: FormatCnpjInput): string {
  return digits.replace(
    /^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,
    '$1.$2.$3/$4-$5',
  );
}

export function addressSummary({ address }: AddressSummaryInput): string {
  const line = [address.street, address.number].join(', ');
  const complement = address.complement ? ` – ${address.complement}` : '';
  return `${line}${complement} · ${address.bairro} · ${address.city}/${address.uf}`;
}
