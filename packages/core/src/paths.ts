import { isAbsolute, relative, resolve, sep } from 'node:path';
import { OpenUpgradeError } from './errors.js';

/** Normalises a path to forward slashes so output is stable across platforms. */
export function toPosixPath(path: string): string {
  return path.split(sep).join('/');
}

/** True when `candidate` resolves inside `root` (or is `root` itself). */
export function isPathInside(root: string, candidate: string): boolean {
  const relativePath = relative(resolve(root), resolve(candidate));
  return relativePath === '' || (!relativePath.startsWith('..') && !isAbsolute(relativePath));
}

/**
 * Resolves a project-relative path and refuses anything that escapes the root.
 *
 * Every file the agent touches goes through this function, so a traversal in a
 * model-supplied path cannot reach the host filesystem.
 */
export function resolveWithinRoot(root: string, requestedPath: string): string {
  const absoluteRoot = resolve(root);
  const resolved = resolve(absoluteRoot, requestedPath);

  if (!isPathInside(absoluteRoot, resolved)) {
    throw new OpenUpgradeError(
      'PATH_OUTSIDE_PROJECT',
      `Path "${requestedPath}" resolves outside the project root`,
    );
  }

  return resolved;
}

/** Path of `target` relative to `root`, in POSIX form. */
export function relativeToRoot(root: string, target: string): string {
  return toPosixPath(relative(resolve(root), resolve(target)));
}
