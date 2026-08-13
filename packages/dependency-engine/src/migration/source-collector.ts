import semver from 'semver';
import { isRecord, type DependencyUpdate, type MigrationSource } from '@openupgrade/core';

/** Upper bound on collected text, so prompts stay within model context. */
const MAX_SOURCE_CHARS = 24_000;
const MAX_RELEASES = 40;

export interface SourceCollectorOptions {
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
  /** GitHub token, read from the environment by the caller. Optional. */
  readonly githubToken?: string;
  readonly githubApiUrl?: string;
}

interface GitHubRepository {
  readonly owner: string;
  readonly repo: string;
}

/** Extracts `owner/repo` from a normalised GitHub URL. */
export function parseGitHubRepository(url: string | undefined): GitHubRepository | undefined {
  if (url === undefined) {
    return undefined;
  }
  const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)/.exec(url);
  const owner = match?.[1];
  const repo = match?.[2];
  return owner === undefined || repo === undefined ? undefined : { owner, repo };
}

/** True when a release tag falls in the half-open range (from, to]. */
export function isTagInRange(tag: string, from: string, to: string): boolean {
  const version = semver.coerce(tag);
  if (version === null) {
    return false;
  }
  return semver.gt(version, from) && semver.lte(version, to);
}

function truncate(text: string): string {
  return text.length <= MAX_SOURCE_CHARS
    ? text
    : `${text.slice(0, MAX_SOURCE_CHARS)}\n\n[truncated]`;
}

/**
 * Collects the raw evidence for an upgrade: GitHub releases between the two
 * versions, and the repository changelog as a fallback.
 *
 * Collection is deterministic and read-only. Failures are swallowed and simply
 * produce fewer sources, which the caller reports as an incomplete analysis.
 */
export class MigrationSourceCollector {
  readonly #fetch: typeof fetch;
  readonly #timeoutMs: number;
  readonly #apiUrl: string;
  readonly #token: string | undefined;

  constructor(options: SourceCollectorOptions = {}) {
    this.#fetch = options.fetchImpl ?? globalThis.fetch;
    this.#timeoutMs = options.timeoutMs ?? 15_000;
    this.#apiUrl = (options.githubApiUrl ?? 'https://api.github.com').replace(/\/$/, '');
    this.#token = options.githubToken;
  }

  async collect(update: DependencyUpdate): Promise<readonly MigrationSource[]> {
    const repository = parseGitHubRepository(update.repositoryUrl);
    if (repository === undefined) {
      return [];
    }

    const from = update.currentVersion ?? update.targetVersion;
    const [releases, changelog] = await Promise.all([
      this.#collectReleases(repository, from, update.targetVersion),
      this.#collectChangelog(repository),
    ]);

    return [...releases, ...changelog];
  }

  async #request(url: string, accept: string): Promise<Response | undefined> {
    try {
      const response = await this.#fetch(url, {
        headers: {
          accept,
          'user-agent': 'openupgrade',
          ...(this.#token === undefined ? {} : { authorization: `Bearer ${this.#token}` }),
        },
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
      return response.ok ? response : undefined;
    } catch {
      return undefined;
    }
  }

  async #collectReleases(
    repository: GitHubRepository,
    from: string,
    to: string,
  ): Promise<readonly MigrationSource[]> {
    const url = `${this.#apiUrl}/repos/${repository.owner}/${repository.repo}/releases?per_page=${String(MAX_RELEASES)}`;
    const response = await this.#request(url, 'application/vnd.github+json');
    if (response === undefined) {
      return [];
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return [];
    }
    if (!Array.isArray(payload)) {
      return [];
    }

    return payload
      .filter(isRecord)
      .filter((release) => {
        const tag = release['tag_name'];
        return typeof tag === 'string' && isTagInRange(tag, from, to);
      })
      .map((release) => {
        const tag = String(release['tag_name']);
        const body = typeof release['body'] === 'string' ? release['body'] : '';
        const source: MigrationSource = {
          kind: 'release-notes',
          content: truncate(`# ${tag}\n\n${body}`),
          ...(typeof release['html_url'] === 'string' ? { url: release['html_url'] } : {}),
        };
        return source;
      });
  }

  async #collectChangelog(repository: GitHubRepository): Promise<readonly MigrationSource[]> {
    const candidates = ['CHANGELOG.md', 'CHANGELOG.MD', 'History.md', 'docs/migration.md'];

    for (const path of candidates) {
      const url = `https://raw.githubusercontent.com/${repository.owner}/${repository.repo}/HEAD/${path}`;
      const response = await this.#request(url, 'text/plain');
      if (response === undefined) {
        continue;
      }
      const content = await response.text();
      if (content.trim() === '') {
        continue;
      }
      return [
        {
          kind: path.includes('migration') ? 'migration-guide' : 'changelog',
          url,
          content: truncate(content),
        },
      ];
    }

    return [];
  }
}
