import type {
  AddressSummaryInput,
  FormatCnpjInput,
} from '@/shared/church-settings/church-settings-format.types';

/** `12abc34501de35` as `12.ABC.345/01DE-35`; anything unfinished keeps its shape. */
export function formatCnpj({ cnpj }: FormatCnpjInput): string {
  return cnpj
    .toUpperCase()
    .replace(
      /^([0-9A-Z]{2})([0-9A-Z]{3})([0-9A-Z]{3})([0-9A-Z]{4})(\d{2})$/,
      '$1.$2.$3/$4-$5',
    );
}

export function addressSummary({ address }: AddressSummaryInput): string {
  const line = [address.street, address.number].join(', ');
  const complement = address.complement ? ` – ${address.complement}` : '';
  return `${line}${complement} · ${address.bairro} · ${address.city}/${address.uf}`;
}
