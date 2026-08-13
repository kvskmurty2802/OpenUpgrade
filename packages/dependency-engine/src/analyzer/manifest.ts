import { join } from 'node:path';
import {
  DEPENDENCY_KINDS,
  OpenUpgradeError,
  isRecord,
  readJsonFile,
  readString,
  readStringMap,
  optionalField,
  type DeclaredDependency,
  type PackageManifest,
} from '@openupgrade/core';

/**
 * Converts unvalidated JSON into a {@link PackageManifest}.
 *
 * Fields with unexpected types are dropped rather than trusted, so a malformed
 * manifest degrades the analysis instead of corrupting it.
 */
export function parseManifest(input: unknown, source = 'package.json'): PackageManifest {
  if (!isRecord(input)) {
    throw new OpenUpgradeError('INVALID_MANIFEST', `${source} does not contain an object`);
  }

  const workspaces = input['workspaces'];
  const workspacePatterns = Array.isArray(workspaces)
    ? workspaces.filter((entry): entry is string => typeof entry === 'string')
    : isRecord(workspaces) && Array.isArray(workspaces['packages'])
      ? workspaces['packages'].filter((entry): entry is string => typeof entry === 'string')
      : undefined;

  return {
    ...optionalField('name', readString(input, 'name')),
    ...optionalField('version', readString(input, 'version')),
    ...optionalField(
      'private',
      typeof input['private'] === 'boolean' ? input['private'] : undefined,
    ),
    ...optionalField('packageManager', readString(input, 'packageManager')),
    ...optionalField('engines', readStringMap(input, 'engines')),
    ...optionalField('scripts', readStringMap(input, 'scripts')),
    ...optionalField('dependencies', readStringMap(input, 'dependencies')),
    ...optionalField('devDependencies', readStringMap(input, 'devDependencies')),
    ...optionalField('peerDependencies', readStringMap(input, 'peerDependencies')),
    ...optionalField('optionalDependencies', readStringMap(input, 'optionalDependencies')),
    ...optionalField('workspaces', workspacePatterns),
  };
}

/** Reads and parses `package.json` from a project root. */
export async function readManifest(root: string): Promise<PackageManifest> {
  const path = join(root, 'package.json');
  return parseManifest(await readJsonFile(path), path);
}

/**
 * Flattens every declared dependency into a single list.
 *
 * A package declared in more than one section appears once per section; callers
 * that upgrade dependencies work from the first match.
 */
export function collectDeclaredDependencies(
  manifest: PackageManifest,
): readonly DeclaredDependency[] {
  return DEPENDENCY_KINDS.flatMap((kind) =>
    Object.entries(manifest[kind] ?? {}).map(([name, range]) => ({ name, range, kind })),
  );
}
