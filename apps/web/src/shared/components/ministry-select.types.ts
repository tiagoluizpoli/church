/** A Ministry as the list endpoints return it in their `options`. */
export interface MinistrySelectMinistry {
  id: string;
  name: string;
}

/** One choice in the list: a Ministry, or a broad choice such as "Todos os ministérios". */
export interface MinistrySelectOption {
  value: string;
  label: string;
}

/** A run of choices; the broad ones and the Ministries each form one, split by a separator. */
export interface MinistrySelectGroup {
  value: 'broad' | 'ministries';
  items: MinistrySelectOption[];
}

export interface MinistrySelectProps {
  id?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  /** The Ministries to choose from, in the server's order; the search runs among them on the client. */
  ministries: readonly MinistrySelectMinistry[];
  /** Choices above the Ministries, each with the sentinel value its caller maps (e.g. "all", "none"). */
  broadOptions?: readonly MinistrySelectOption[];
  /** A Ministry id or a broad option's value; anything else shows the placeholder. */
  value: string | undefined;
  onValueChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}
