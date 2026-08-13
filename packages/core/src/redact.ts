const REDACTED = '[redacted]';

/** Token shapes that must never reach logs, pull requests or model prompts. */
const SECRET_PATTERNS: readonly RegExp[] = [
  /gh[pousr]_[A-Za-z0-9]{16,}/g, // GitHub tokens
  /github_pat_[A-Za-z0-9_]{20,}/g,
  /sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}/g, // OpenAI / Anthropic keys
  /AIza[A-Za-z0-9_-]{20,}/g, // Google API keys
  /\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/g,
  /(?<=:\/\/)[^:@/\s]+:[^@/\s]+(?=@)/g, // credentials embedded in URLs
];

/**
 * Removes credentials from text before it is logged or sent anywhere.
 *
 * `knownSecrets` should carry values read from the environment (API keys,
 * installation tokens) so they are stripped even when their shape is unknown.
 */
export function redactSecrets(text: string, knownSecrets: readonly string[] = []): string {
  let output = text;

  for (const secret of knownSecrets) {
    // Short values would match far too much; treat them as non-secret.
    if (secret.length < 8) {
      continue;
    }
    output = output.split(secret).join(REDACTED);
  }

  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(pattern, REDACTED);
  }

  return output;
}
