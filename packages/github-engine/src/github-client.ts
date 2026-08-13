import {
  OpenUpgradeError,
  firstOfArray,
  isRecord,
  readString,
  redactSecrets,
} from '@openupgrade/core';
import type { RepositoryRef } from './repository.js';

export const GITHUB_API_URL = 'https://api.github.com';

export interface GitHubClientOptions {
  readonly token: string;
  readonly apiUrl?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

export interface PullRequestInput {
  readonly ref: RepositoryRef;
  readonly title: string;
  readonly body: string;
  /** Branch containing the changes. */
  readonly head: string;
  /** Branch to merge into. */
  readonly base: string;
  readonly draft?: boolean;
  readonly labels?: readonly string[];
}

export interface PullRequest {
  readonly number: number;
  readonly url: string;
}

/**
 * Minimal GitHub REST client covering what an upgrade run needs.
 *
 * Pull requests are opened but never merged, and no write happens outside the
 * upgrade branch.
 */
export class GitHubClient {
  readonly #token: string;
  readonly #apiUrl: string;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;

  constructor(options: GitHubClientOptions) {
    this.#token = options.token;
    this.#apiUrl = (options.apiUrl ?? GITHUB_API_URL).replace(/\/$/, '');
    this.#timeoutMs = options.timeoutMs ?? 30_000;
    this.#fetch = options.fetchImpl ?? globalThis.fetch;
  }

  async #request(path: string, init?: RequestInit): Promise<unknown> {
    let response: Response;
    try {
      response = await this.#fetch(`${this.#apiUrl}${path}`, {
        ...init,
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${this.#token}`,
          'x-github-api-version': '2022-11-28',
          'user-agent': 'openupgrade',
          ...(init?.body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
    } catch (cause) {
      throw new OpenUpgradeError('GITHUB_UNREACHABLE', 'Cannot reach the GitHub API', { cause });
    }

    if (!response.ok) {
      const detail = redactSecrets(await response.text().catch(() => ''), [this.#token]);
      throw new OpenUpgradeError(
        'GITHUB_REQUEST_FAILED',
        `GitHub responded ${String(response.status)} for ${path}: ${detail.slice(0, 400)}`,
      );
    }

    return response.status === 204 ? undefined : await response.json();
  }

  /** Default branch of a repository, used as the pull request base. */
  async getDefaultBranch(ref: RepositoryRef): Promise<string> {
    const payload = await this.#request(`/repos/${ref.owner}/${ref.repo}`);
    const branch = isRecord(payload) ? readString(payload, 'default_branch') : undefined;
    if (branch === undefined) {
      throw new OpenUpgradeError(
        'GITHUB_RESPONSE_INVALID',
        `Cannot read the default branch of ${ref.owner}/${ref.repo}`,
      );
    }
    return branch;
  }

  /** Finds an open pull request for a head branch, if one already exists. */
  async findOpenPullRequest(ref: RepositoryRef, head: string): Promise<PullRequest | undefined> {
    const payload = await this.#request(
      `/repos/${ref.owner}/${ref.repo}/pulls?state=open&head=${encodeURIComponent(`${ref.owner}:${head}`)}`,
    );
    const first = firstOfArray(payload);
    if (!isRecord(first)) {
      return undefined;
    }
    const number = first['number'];
    const url = readString(first, 'html_url');
    return typeof number === 'number' && url !== undefined ? { number, url } : undefined;
  }

  /** Opens a pull request and applies labels when requested. */
  async createPullRequest(input: PullRequestInput): Promise<PullRequest> {
    const payload = await this.#request(`/repos/${input.ref.owner}/${input.ref.repo}/pulls`, {
      method: 'POST',
      body: JSON.stringify({
        title: input.title,
        body: input.body,
        head: input.head,
        base: input.base,
        draft: input.draft ?? false,
      }),
    });

    if (!isRecord(payload)) {
      throw new OpenUpgradeError('GITHUB_RESPONSE_INVALID', 'GitHub returned no pull request');
    }
    const number = payload['number'];
    const url = readString(payload, 'html_url');
    if (typeof number !== 'number' || url === undefined) {
      throw new OpenUpgradeError('GITHUB_RESPONSE_INVALID', 'GitHub returned an unusable payload');
    }

    if (input.labels !== undefined && input.labels.length > 0) {
      // Labels are cosmetic: a failure here must not discard a created PR.
      try {
        await this.#request(
          `/repos/${input.ref.owner}/${input.ref.repo}/issues/${String(number)}/labels`,
          { method: 'POST', body: JSON.stringify({ labels: input.labels }) },
        );
      } catch {
        // Ignored on purpose.
      }
    }

    return { number, url };
  }
}
