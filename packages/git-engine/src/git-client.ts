import { resolve } from 'node:path';
import {
  OpenUpgradeError,
  isCommandSuccessful,
  redactSecrets,
  spawnCommand,
  type CommandResult,
} from '@openupgrade/core';

export interface GitClientOptions {
  readonly root: string;
  readonly timeoutMs?: number;
  /** Values stripped from error messages, such as push tokens. */
  readonly secrets?: readonly string[];
}

export interface DiffStat {
  readonly files: number;
  readonly insertions: number;
  readonly deletions: number;
}

/**
 * Thin wrapper over the git CLI.
 *
 * git runs on the host rather than in the sandbox: it operates on the developer's
 * repository and credentials, and it is not the untrusted project code the
 * sandbox exists to contain.
 */
export class GitClient {
  readonly #root: string;
  readonly #timeoutMs: number;
  readonly #secrets: readonly string[];

  constructor(options: GitClientOptions) {
    this.#root = resolve(options.root);
    this.#timeoutMs = options.timeoutMs ?? 120_000;
    this.#secrets = options.secrets ?? [];
  }

  get root(): string {
    return this.#root;
  }

  /** Runs a git command and returns the raw result, successful or not. */
  async run(args: readonly string[]): Promise<CommandResult> {
    return spawnCommand({
      command: 'git',
      args,
      cwd: this.#root,
      timeoutMs: this.#timeoutMs,
    });
  }

  /** Runs a git command and returns trimmed stdout, throwing on failure. */
  async capture(args: readonly string[]): Promise<string> {
    const result = await this.run(args);
    if (!isCommandSuccessful(result)) {
      throw new OpenUpgradeError(
        'GIT_COMMAND_FAILED',
        redactSecrets(
          `git ${args.join(' ')} failed: ${result.stderr.trim() || result.stdout.trim()}`,
          this.#secrets,
        ),
      );
    }
    return result.stdout.trim();
  }

  async isRepository(): Promise<boolean> {
    return isCommandSuccessful(await this.run(['rev-parse', '--is-inside-work-tree']));
  }

  async currentBranch(): Promise<string> {
    return this.capture(['rev-parse', '--abbrev-ref', 'HEAD']);
  }

  /** True when the working tree has uncommitted changes. */
  async hasChanges(): Promise<boolean> {
    return (await this.capture(['status', '--porcelain'])) !== '';
  }

  async branchExists(branch: string): Promise<boolean> {
    return isCommandSuccessful(
      await this.run(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]),
    );
  }

  /** Creates and checks out a branch, failing if it already exists. */
  async createBranch(branch: string): Promise<void> {
    if (await this.branchExists(branch)) {
      throw new OpenUpgradeError('BRANCH_EXISTS', `Branch ${branch} already exists`);
    }
    await this.capture(['checkout', '-b', branch]);
  }

  async checkout(branch: string): Promise<void> {
    await this.capture(['checkout', branch]);
  }

  async stageAll(): Promise<void> {
    await this.capture(['add', '--all']);
  }

  /**
   * Commits the staged changes.
   *
   * Authorship is set per-command so a run never depends on, or modifies, the
   * user's global git configuration.
   */
  async commit(message: string, author = 'OpenUpgrade <noreply@openupgrade.dev>'): Promise<string> {
    await this.capture([
      '-c',
      `user.name=${author.split('<')[0]?.trim() ?? 'OpenUpgrade'}`,
      '-c',
      `user.email=${/<(.+)>/.exec(author)?.[1] ?? 'noreply@openupgrade.dev'}`,
      'commit',
      '--message',
      message,
    ]);
    return this.capture(['rev-parse', 'HEAD']);
  }

  /** Unified diff of the working tree, optionally staged only. */
  async diff(staged = false): Promise<string> {
    return this.capture(staged ? ['diff', '--cached'] : ['diff']);
  }

  /** Paths changed in the working tree, relative to the repository root. */
  async changedFiles(): Promise<readonly string[]> {
    const output = await this.capture(['status', '--porcelain']);
    return output === ''
      ? []
      : output
          .split('\n')
          .map((line) => line.slice(3).trim())
          .filter((path) => path !== '');
  }

  /** Summary counts from `git diff --numstat`. */
  async diffStat(staged = false): Promise<DiffStat> {
    const output = await this.capture(
      staged ? ['diff', '--cached', '--numstat'] : ['diff', '--numstat'],
    );
    return parseNumstat(output);
  }

  /** Restores the working tree, discarding every uncommitted change. */
  async resetHard(): Promise<void> {
    await this.capture(['reset', '--hard', 'HEAD']);
    await this.capture(['clean', '--force', '-d']);
  }

  async remoteUrl(remote = 'origin'): Promise<string | undefined> {
    const result = await this.run(['remote', 'get-url', remote]);
    return isCommandSuccessful(result) ? result.stdout.trim() : undefined;
  }

  /** Pushes a branch. `pushUrl` carries credentials and is never logged. */
  async push(branch: string, pushUrl?: string): Promise<void> {
    const target = pushUrl ?? 'origin';
    const result = await this.run(['push', '--set-upstream', target, branch]);
    if (!isCommandSuccessful(result)) {
      throw new OpenUpgradeError(
        'GIT_PUSH_FAILED',
        redactSecrets(`Cannot push ${branch}: ${result.stderr.trim()}`, [
          ...this.#secrets,
          ...(pushUrl === undefined ? [] : [pushUrl]),
        ]),
      );
    }
  }
}

/** Parses `git diff --numstat` output into totals. */
export function parseNumstat(output: string): DiffStat {
  if (output.trim() === '') {
    return { files: 0, insertions: 0, deletions: 0 };
  }

  let insertions = 0;
  let deletions = 0;
  let files = 0;

  for (const line of output.split('\n')) {
    const [added, removed] = line.split('\t');
    if (added === undefined || removed === undefined) {
      continue;
    }
    files += 1;
    // Binary files report "-" instead of a count.
    insertions += Number.parseInt(added, 10) || 0;
    deletions += Number.parseInt(removed, 10) || 0;
  }

  return { files, insertions, deletions };
}
