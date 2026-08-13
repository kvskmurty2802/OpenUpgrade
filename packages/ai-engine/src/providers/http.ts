import { OpenUpgradeError, redactSecrets } from '@openupgrade/core';

export interface JsonRequestOptions {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
  readonly timeoutMs: number;
  readonly fetchImpl: typeof fetch;
  /** Secrets stripped from any error text before it reaches a log. */
  readonly secrets: readonly string[];
  /** Provider name used in error messages. */
  readonly provider: string;
}

/**
 * Posts JSON and returns the parsed response.
 *
 * Error bodies are redacted before they are attached to the thrown error, so a
 * provider echoing a key back never leaks it into logs.
 */
export async function postJson(options: JsonRequestOptions): Promise<unknown> {
  let response: Response;
  try {
    response = await options.fetchImpl(options.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...options.headers },
      body: JSON.stringify(options.body),
      signal: AbortSignal.timeout(options.timeoutMs),
    });
  } catch (cause) {
    throw new OpenUpgradeError('MODEL_UNREACHABLE', `Cannot reach the ${options.provider} API`, {
      cause,
    });
  }

  if (!response.ok) {
    const detail = redactSecrets(await response.text().catch(() => ''), options.secrets);
    throw new OpenUpgradeError(
      'MODEL_REQUEST_FAILED',
      `${options.provider} responded ${String(response.status)}: ${detail.slice(0, 500)}`,
    );
  }

  try {
    return await response.json();
  } catch (cause) {
    throw new OpenUpgradeError(
      'MODEL_RESPONSE_INVALID',
      `${options.provider} returned a malformed response`,
      { cause },
    );
  }
}

/** Reads an API key from the environment, failing with a clear message. */
export function requireApiKey(envVar: string, provider: string): string {
  const value = process.env[envVar];
  if (value === undefined || value.trim() === '') {
    throw new OpenUpgradeError(
      'MISSING_API_KEY',
      `${provider} requires the ${envVar} environment variable`,
    );
  }
  return value;
}
