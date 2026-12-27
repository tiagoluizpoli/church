export interface SignInFormProps {
  onSwitchToSignUp?: () => void;
  redirectTo?: string;
  /** Set by the password-reset flow, and by Account deletion, when they return here. */
  notice?: 'password-changed' | 'account-deleted' | 'session-expired';
}

export interface FieldErrorsProps {
  id: string;
  errors: ({ message?: string } | undefined)[];
}
