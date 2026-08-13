import semver from 'semver';
import type { DependencyUpdate } from '@openupgrade/core';

/** Reduces a package name to the safe subset of a git ref. */
export function slugifyPackageName(name: string): string {
  return name
    .replace(/^@/, '')
    .replace(/[/\\]/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .toLowerCase();
}

/**
 * Shortens a version for a branch name: `5.1.0` becomes `5`, because a branch
 * is about the major migration, not the exact patch.
 */
export function shortenVersion(version: string): string {
  const parsed = semver.parse(version) ?? semver.coerce(version);
  return parsed === null ? version.replace(/[^a-zA-Z0-9._-]/g, '-') : String(parsed.major);
}

/**
 * Builds the branch name for an upgrade, e.g. `upgrade/express-4-to-5`.
 *
 * Upgrades within a major keep the minor so two runs on the same major do not
 * collide, e.g. `upgrade/vitest-4.0-to-4.1`.
 */
export function buildUpgradeBranchName(update: DependencyUpdate): string {
  const from = update.currentVersion ?? update.currentRange;
  const to = update.targetVersion;
  const fromMajor = shortenVersion(from);
  const toMajor = shortenVersion(to);

  if (fromMajor !== toMajor) {
    return `upgrade/${slugifyPackageName(update.name)}-${fromMajor}-to-${toMajor}`;
  }

  const withMinor = (version: string): string => {
    const parsed = semver.parse(version) ?? semver.coerce(version);
    return parsed === null ? version : `${String(parsed.major)}.${String(parsed.minor)}`;
  };

  return `upgrade/${slugifyPackageName(update.name)}-${withMinor(from)}-to-${withMinor(to)}`;
}
