export interface RepositoryRef {
  readonly owner: string;
  readonly repo: string;
}

/**
 * Extracts `owner/repo` from any form of GitHub remote: https, ssh or the
 * `owner/repo` shorthand.
 */
export function parseRepositoryRef(remote: string): RepositoryRef | undefined {
  const cleaned = remote
    .trim()
    .replace(/^git\+/, '')
    .replace(/\.git$/, '');

  const patterns = [
    /^https?:\/\/[^/]*github\.com\/([\w.-]+)\/([\w.-]+)/,
    /^git@[^:]*github\.com:([\w.-]+)\/([\w.-]+)/,
    /^ssh:\/\/git@[^/]*github\.com\/([\w.-]+)\/([\w.-]+)/,
    /^([\w.-]+)\/([\w.-]+)$/,
  ];

  for (const pattern of patterns) {
    const match = pattern.exec(cleaned);
    const owner = match?.[1];
    const repo = match?.[2];
    if (owner !== undefined && repo !== undefined) {
      return { owner, repo };
    }
  }

  return undefined;
}

/**
 * Builds an authenticated push URL.
 *
 * The token is embedded in the URL because git offers no other non-interactive
 * way to pass it; callers must keep the result out of logs, and `redactSecrets`
 * strips this shape.
 */
export function buildAuthenticatedPushUrl(ref: RepositoryRef, token: string): string {
  return `https://x-access-token:${token}@github.com/${ref.owner}/${ref.repo}.git`;
}
