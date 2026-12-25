export interface NameRefusal {
  nameError?: string;
  formError?: string;
}

export interface NameInput {
  name: string;
}

export interface SaveErrorInput {
  error: unknown;
}

export interface ErrorBody {
  error?: string;
}

export type RefusalStatus = 'forbidden' | 'not-found' | 'failed';
