export interface ChurchKeyInput {
  churchId: string | undefined;
}

export interface FieldErrorsOfInput {
  error: unknown;
}

export interface CheckChurchSlugInput {
  slug: string;
}

/** The worded body of a refused logo request. */
export interface LogoRefusalBody {
  message?: string;
}

export interface LogoErrorOfInput {
  error: unknown;
}
