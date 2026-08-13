import type { FileChange } from '@openupgrade/core';

/**
 * Records every file the agent modified together with the reason it gave.
 *
 * The record is what the pull request reports, so a change the agent cannot
 * explain is still visible to the reviewer.
 */
export class FileChangeRecorder {
  readonly #changes = new Map<string, string>();

  record(path: string, reason: string): void {
    const existing = this.#changes.get(path);
    this.#changes.set(
      path,
      existing === undefined || existing === reason ? reason : `${existing}; ${reason}`,
    );
  }

  list(): readonly FileChange[] {
    return [...this.#changes.entries()]
      .map(([path, reason]) => ({ path, reason }))
      .sort((left, right) => left.path.localeCompare(right.path));
  }

  get size(): number {
    return this.#changes.size;
  }

  clear(): void {
    this.#changes.clear();
  }
}
