/** Why an operation asks for no permission. */
export type NoPermissionReason =
  /** Open to anybody, signed in or not. */
  | 'public'
  /** For a signed-in person, before or outside any Church. */
  | 'outside-any-church'
  /** Any Church Member asking what they may do. */
  | 'own-capabilities'
  /** Answers 404 to everyone. */
  | 'closed'
  /** Better Auth's own routes, which it guards itself. */
  | 'better-auth';

/** The permission an operation asks for, or why it asks for none. */
export type OperationDeclaration<TPermission> =
  | {
      permission: TPermission;
      /** Also accepted when the person it changes is the caller. */
      onYourself?: TPermission;
    }
  | { noPermission: NoPermissionReason };

/**
 * One line per operation of a Module, by `operationId`, or by `METHOD /path` for
 * a route without one.
 */
export type OperationDeclarations<TPermission> = Readonly<
  Record<string, OperationDeclaration<TPermission>>
>;
