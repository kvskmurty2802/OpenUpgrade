import {
  OpenUpgradeError,
  isRecord,
  optionalField,
  readString,
  readStringMap,
  type RegistryPackument,
  type RegistryVersion,
} from '@openupgrade/core';

export const DEFAULT_REGISTRY_URL = 'https://registry.npmjs.org';

/** Abbreviated packument media type: smaller payloads, same fields we need. */
const PACKUMENT_ACCEPT = 'application/vnd.npm.install-v1+json';

export interface RegistryClientOptions {
  readonly registryUrl?: string;
  readonly timeoutMs?: number;
  /** Injected for tests; defaults to the global fetch. */
  readonly fetchImpl?: typeof fetch;
}

/** Normalises a repository field to a browsable https URL. */
export function normalizeRepositoryUrl(value: string | undefined): string | undefined {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }

  const trimmed = value
    .trim()
    .replace(/^git\+/, '')
    .replace(/\.git$/, '');

  if (trimmed.startsWith('git@')) {
    return `https://${trimmed.slice('git@'.length).replace(':', '/')}`;
  }
  if (trimmed.startsWith('git://')) {
    return `https://${trimmed.slice('git://'.length)}`;
  }
  if (trimmed.startsWith('http://')) {
    return `https://${trimmed.slice('http://'.length)}`;
  }
  if (trimmed.startsWith('https://')) {
    return trimmed;
  }
  // Shorthand such as `expressjs/express` or `github:expressjs/express`.
  const shorthand = /^(?:github:)?([\w.-]+\/[\w.-]+)$/.exec(trimmed);
  return shorthand === null ? undefined : `https://github.com/${shorthand[1] ?? ''}`;
}

function extractRepositoryUrl(document: Record<string, unknown>): string | undefined {
  const repository = document['repository'];
  if (typeof repository === 'string') {
    return normalizeRepositoryUrl(repository);
  }
  if (isRecord(repository)) {
    return normalizeRepositoryUrl(readString(repository, 'url'));
  }
  return undefined;
}

function extractVersions(document: Record<string, unknown>): readonly RegistryVersion[] {
  const versions = document['versions'];
  if (!isRecord(versions)) {
    return [];
  }

  return Object.entries(versions).flatMap(([version, value]) => {
    if (!isRecord(value)) {
      return [];
    }
    const entry: RegistryVersion = {
      version,
      ...optionalField('deprecated', readString(value, 'deprecated')),
      ...optionalField('engines', readStringMap(value, 'engines')),
    };
    return [entry];
  });
}

/** Converts a raw packument document into the subset OpenUpgrade uses. */
export function parsePackument(document: unknown, packageName: string): RegistryPackument {
  if (!isRecord(document)) {
    throw new OpenUpgradeError('INVALID_PACKUMENT', `Registry returned no data for ${packageName}`);
  }

  return {
    name: readString(document, 'name') ?? packageName,
    distTags: readStringMap(document, 'dist-tags') ?? {},
    versions: extractVersions(document),
    ...optionalField('repositoryUrl', extractRepositoryUrl(document)),
    ...optionalField('homepage', readString(document, 'homepage')),
    ...optionalField('time', readStringMap(document, 'time')),
  };
}

/**
 * Read-only npm registry client.
 *
 * Results are memoised per instance: an upgrade run inspects the same packages
 * repeatedly and the registry should be asked once.
 */
export class NpmRegistryClient {
  readonly #registryUrl: string;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;
  readonly #cache = new Map<string, Promise<RegistryPackument>>();

  constructor(options: RegistryClientOptions = {}) {
    this.#registryUrl = (options.registryUrl ?? DEFAULT_REGISTRY_URL).replace(/\/$/, '');
    this.#timeoutMs = options.timeoutMs ?? 15_000;
    this.#fetch = options.fetchImpl ?? globalThis.fetch;
  }

  /** Fetches package metadata, reusing an in-flight or completed request. */
  async getPackument(packageName: string): Promise<RegistryPackument> {
    const cached = this.#cache.get(packageName);
    if (cached !== undefined) {
      return cached;
    }

    const pending = this.#fetchPackument(packageName);
    this.#cache.set(packageName, pending);

    try {
      return await pending;
    } catch (error) {
      // A failed lookup must not poison later attempts.
      this.#cache.delete(packageName);
      throw error;
    }
  }

  async #fetchPackument(packageName: string): Promise<RegistryPackument> {
    // Scoped names contain a slash that must survive as %2f in the path.
    const url = `${this.#registryUrl}/${encodeURIComponent(packageName)}`;

    let response: Response;
    try {
      response = await this.#fetch(url, {
        headers: { accept: PACKUMENT_ACCEPT },
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
    } catch (cause) {
      throw new OpenUpgradeError(
        'REGISTRY_UNREACHABLE',
        `Cannot reach the npm registry for ${packageName}`,
        { cause },
      );
    }

    if (response.status === 404) {
      throw new OpenUpgradeError('PACKAGE_NOT_FOUND', `Package ${packageName} is not published`);
    }
    if (!response.ok) {
      throw new OpenUpgradeError(
        'REGISTRY_ERROR',
        `Registry responded ${String(response.status)} for ${packageName}`,
      );
    }

    return parsePackument(await response.json(), packageName);
  }
}
