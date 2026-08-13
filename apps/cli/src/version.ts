import { readFileSync } from 'node:fs';

/**
 * Reads the CLI version from its own package.json so the manifest stays the
 * single source of truth. Resolves relative to this module, which sits one
 * level below the package root both in `src` and in `dist`.
 */
export function readCliVersion(): string {
  const manifestUrl = new URL('../package.json', import.meta.url);
  const manifest: unknown = JSON.parse(readFileSync(manifestUrl, 'utf8'));

  if (
    typeof manifest !== 'object' ||
    manifest === null ||
    !('version' in manifest) ||
    typeof manifest.version !== 'string'
  ) {
    throw new Error('Unable to read "version" from the CLI package manifest');
  }

  return manifest.version;
}
