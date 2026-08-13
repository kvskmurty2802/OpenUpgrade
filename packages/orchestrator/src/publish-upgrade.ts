import { OpenUpgradeError, createLogger, type Logger, type UpgradeResult } from '@openupgrade/core';
import {
  type GitClient,
  buildCommitMessage,
  buildUpgradeBranchName,
} from '@openupgrade/git-engine';
import {
  type GitHubClient,
  buildAuthenticatedPushUrl,
  buildPullRequestBody,
  buildPullRequestLabels,
  buildPullRequestTitle,
  parseRepositoryRef,
} from '@openupgrade/github-engine';

export interface PublishOptions {
  readonly result: UpgradeResult;
  readonly git: GitClient;
  readonly logger?: Logger;
  /** Omit to commit on a branch without opening a pull request. */
  readonly github?: {
    readonly client: GitHubClient;
    readonly token: string;
    /** Remote URL or `owner/repo`. Defaults to the `origin` remote. */
    readonly remote?: string;
    readonly draft?: boolean;
  };
}

/**
 * Commits a validated upgrade on its own branch and opens a pull request.
 *
 * Refuses to run unless validation passed, and never touches the branch it
 * started from beyond creating a new one from it.
 */
export async function publishUpgrade(options: PublishOptions): Promise<UpgradeResult> {
  const logger = options.logger ?? createLogger({ level: 'silent' });
  const { result, git } = options;

  if (result.outcome !== 'succeeded') {
    throw new OpenUpgradeError(
      'PUBLISH_REFUSED',
      'Only a validated upgrade may be committed and opened as a pull request',
    );
  }
  if (!(await git.isRepository())) {
    throw new OpenUpgradeError('NOT_A_REPOSITORY', `${git.root} is not a git repository`);
  }

  const branch = buildUpgradeBranchName(result.update);
  logger.info(`Creating branch ${branch}`);
  await git.createBranch(branch);

  await git.stageAll();
  const stat = await git.diffStat(true);
  const message = buildCommitMessage({ update: result.update, changes: result.changes, stat });
  await git.commit(message);

  const withBranch: UpgradeResult = { ...result, branch };
  if (options.github === undefined) {
    return withBranch;
  }

  const remote = options.github.remote ?? (await git.remoteUrl());
  const ref = remote === undefined ? undefined : parseRepositoryRef(remote);
  if (ref === undefined) {
    throw new OpenUpgradeError(
      'REMOTE_NOT_RECOGNISED',
      'Cannot determine the GitHub repository from the git remote',
    );
  }

  logger.info(`Pushing ${branch} to ${ref.owner}/${ref.repo}`);
  await git.push(branch, buildAuthenticatedPushUrl(ref, options.github.token));

  const existing = await options.github.client.findOpenPullRequest(ref, branch);
  if (existing !== undefined) {
    logger.info(`Pull request already open: ${existing.url}`);
    return { ...withBranch, pullRequestUrl: existing.url };
  }

  const pullRequest = await options.github.client.createPullRequest({
    ref,
    title: buildPullRequestTitle(result),
    body: buildPullRequestBody(result),
    head: branch,
    base: await options.github.client.getDefaultBranch(ref),
    labels: buildPullRequestLabels(result),
    ...(options.github.draft === undefined ? {} : { draft: options.github.draft }),
  });

  logger.info(`Opened pull request ${pullRequest.url}`);
  return { ...withBranch, pullRequestUrl: pullRequest.url };
}
