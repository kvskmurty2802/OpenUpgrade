import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

/** Directories never worth searching, and never safe to rewrite. */
export const IGNORED_DIRECTORIES: ReadonlySet<string> = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  '.next',
  '.turbo',
  '.cache',
  'out',
]);

/** File extensions the code search considers. */
export const SOURCE_EXTENSIONS: readonly string[] = [
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
];

export interface WalkOptions {
  readonly extensions?: readonly string[];
  readonly maxFiles?: number;
}

/**
 * Yields source files under `root`, skipping build output and dependencies.
 *
 * The traversal is breadth limited by `maxFiles` so an enormous repository
 * cannot stall an agent step.
 */
export async function* walkSourceFiles(
  root: string,
  options: WalkOptions = {},
): AsyncGenerator<string> {
  const extensions = options.extensions ?? SOURCE_EXTENSIONS;
  const maxFiles = options.maxFiles ?? 5_000;
  const queue: string[] = [root];
  let emitted = 0;

  while (queue.length > 0 && emitted < maxFiles) {
    const directory = queue.shift();
    if (directory === undefined) {
      break;
    }

    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const path = join(directory, entry.name);

      if (entry.isDirectory()) {
        if (!IGNORED_DIRECTORIES.has(entry.name)) {
          queue.push(path);
        }
        continue;
      }

      if (entry.isFile() && extensions.some((extension) => entry.name.endsWith(extension))) {
        emitted += 1;
        yield path;
        if (emitted >= maxFiles) {
          return;
        }
      }
    }
  }
}
