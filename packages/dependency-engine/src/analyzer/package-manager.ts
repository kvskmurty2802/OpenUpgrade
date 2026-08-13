import { access } from 'node:fs/promises';
import { join } from 'node:path';
import type { PackageManager, PackageManifest } from '@openupgrade/core';

/** Lock files mapped to the package manager that writes them, in priority order. */
const LOCK_FILES: readonly (readonly [string, PackageManager])[] = [
  ['package-lock.json', 'npm'],
  ['npm-shrinkwrap.json', 'npm'],
  ['yarn.lock', 'yarn'],
  ['pnpm-lock.yaml', 'pnpm'],
  ['bun.lockb', 'bun'],
  ['bun.lock', 'bun'],
];

const PACKAGE_MANAGERS: readonly PackageManager[] = ['npm', 'yarn', 'pnpm', 'bun'];

export interface PackageManagerDetection {
  readonly packageManager: PackageManager;
  /** Lock file name relative to the root, absent when the project has none. */
  readonly lockFile?: string;
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/** Reads the manager from a `packageManager` field such as `pnpm@9.1.0`. */
export function parsePackageManagerField(value: string | undefined): PackageManager | undefined {
  if (value === undefined) {
    return undefined;
  }
  const [name] = value.split('@', 1);
  return PACKAGE_MANAGERS.find((candidate) => candidate === name);
}

/**
 * Detects the package manager from the lock file, falling back to the
 * `packageManager` field and finally to npm.
 */
export async function detectPackageManager(
  root: string,
  manifest: PackageManifest,
): Promise<PackageManagerDetection> {
  for (const [lockFile, packageManager] of LOCK_FILES) {
    if (await exists(join(root, lockFile))) {
      return { packageManager, lockFile };
    }
  }

  return { packageManager: parsePackageManagerField(manifest.packageManager) ?? 'npm' };
}
