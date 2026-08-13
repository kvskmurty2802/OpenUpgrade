import type { DependencyUpdate, FileChange } from '@openupgrade/core';
import type { DiffStat } from './git-client.js';

export interface CommitMessageInput {
  readonly update: DependencyUpdate;
  readonly changes: readonly FileChange[];
  readonly stat?: DiffStat;
}

/**
 * Builds a Conventional Commits message for an upgrade.
 *
 * The body lists the changed files with the agent's stated reason so the commit
 * alone explains the migration, without the pull request for context.
 */
export function buildCommitMessage(input: CommitMessageInput): string {
  const { update, changes } = input;
  const from = update.currentVersion ?? update.currentRange;
  const breaking = update.updateKind === 'major' ? '!' : '';

  const lines = [
    `chore(deps)${breaking}: upgrade ${update.name} from ${from} to ${update.targetVersion}`,
    '',
  ];

  if (changes.length > 0) {
    lines.push('Changes:');
    for (const change of changes) {
      lines.push(`- ${change.path}: ${change.reason}`);
    }
    lines.push('');
  }

  if (input.stat !== undefined && input.stat.files > 0) {
    lines.push(
      `${String(input.stat.files)} file(s) changed, ${String(input.stat.insertions)} insertion(s), ${String(input.stat.deletions)} deletion(s)`,
      '',
    );
  }

  if (update.updateKind === 'major') {
    lines.push(`BREAKING CHANGE: ${update.name} moves to a new major version.`, '');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

/** One-line summary of what changed, used in logs and the pull request title. */
export function buildDiffSummary(changes: readonly FileChange[], stat?: DiffStat): string {
  if (changes.length === 0) {
    return stat === undefined || stat.files === 0
      ? 'No source changes were required.'
      : `${String(stat.files)} file(s) changed.`;
  }

  return `${String(changes.length)} file(s) changed: ${changes
    .map((change) => change.path)
    .join(', ')}`;
}
