/**
 * Base error for every failure raised by OpenUpgrade.
 *
 * A stable `code` is attached so callers can branch on the failure kind without
 * matching on human-readable messages.
 */
export class OpenUpgradeError extends Error {
  readonly code: string;

  constructor(code: string, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = new.target.name;
    this.code = code;
  }
}

/** Raised when user-supplied configuration is missing or invalid. */
export class ConfigurationError extends OpenUpgradeError {
  constructor(message: string, options?: { cause?: unknown }) {
    super('CONFIGURATION_ERROR', message, options);
  }
}

/** Type guard narrowing an unknown thrown value to an {@link OpenUpgradeError}. */
export function isOpenUpgradeError(value: unknown): value is OpenUpgradeError {
  return value instanceof OpenUpgradeError;
}
