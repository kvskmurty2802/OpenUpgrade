import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { OpenUpgradeError, type DependencyKind } from '@openupgrade/core';

/** Range operators preserved when a dependency is bumped. */
const RANGE_PREFIX = /^(\^|~|>=|<=|>|<|=)?\s*/;

/**
 * Rewrites a declared range to a new version, preserving the operator.
 *
 * `^4.21.0` becomes `^5.1.0`, `4.21.0` stays pinned as `5.1.0`. Complex ranges
 * (`||`, hyphen ranges, `x` wildcards) are replaced with a caret range, since
 * preserving them would change which versions the project accepts.
 */
export function bumpRange(currentRange: string, targetVersion: string): string {
  const trimmed = currentRange.trim();

  if (trimmed.includes('||') || trimmed.includes(' - ') || trimmed.includes(' ')) {
    return `^${targetVersion}`;
  }
  if (trimmed === '*' || trimmed === 'latest' || trimmed === '') {
    return trimmed === '' ? `^${targetVersion}` : trimmed;
  }

  const prefix = RANGE_PREFIX.exec(trimmed)?.[1] ?? '';
  return `${prefix}${targetVersion}`;
}

export interface ManifestBumpResult {
  /** The range written to package.json. */
  readonly newRange: string;
  readonly previousRange: string;
}

/**
 * Applies the version bump to package.json deterministically.
 *
 * The dependency change itself is never delegated to the model: the tool knows
 * exactly which version it targets, and a model typo here would be invisible.
 * The file is rewritten with a minimal edit so unrelated formatting survives.
 */
export async function bumpManifestDependency(
  root: string,
  packageName: string,
  kind: DependencyKind,
  targetVersion: string,
): Promise<ManifestBumpResult> {
  const path = join(root, 'package.json');
  const raw = await readFile(path, 'utf8');
  const parsed: unknown = JSON.parse(raw);

  if (typeof parsed !== 'object' || parsed === null) {
    throw new OpenUpgradeError('INVALID_MANIFEST', `${path} does not contain an object`);
  }

  const section = (parsed as Record<string, unknown>)[kind];
  if (typeof section !== 'object' || section === null) {
    throw new OpenUpgradeError(
      'DEPENDENCY_NOT_FOUND',
      `${path} has no "${kind}" section for ${packageName}`,
    );
  }

  const previousRange = (section as Record<string, unknown>)[packageName];
  if (typeof previousRange !== 'string') {
    throw new OpenUpgradeError(
      'DEPENDENCY_NOT_FOUND',
      `${packageName} is not declared in "${kind}"`,
    );
  }

  const newRange = bumpRange(previousRange, targetVersion);

  // Replace the single declaration textually so indentation, key order and
  // trailing newline are untouched.
  const declaration = new RegExp(
    `("${packageName.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}"\\s*:\\s*)"${previousRange.replace(
      /[.*+?^${}()|[\]\\]/g,
      '\\$&',
    )}"`,
  );

  const updated = raw.replace(declaration, `$1"${newRange}"`);
  if (updated === raw) {
    throw new OpenUpgradeError(
      'MANIFEST_EDIT_FAILED',
      `Cannot locate the declaration of ${packageName} in ${path}`,
    );
  }

  await writeFile(path, updated, 'utf8');
  return { newRange, previousRange };
}
