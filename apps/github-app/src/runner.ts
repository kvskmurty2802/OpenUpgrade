import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  OpenUpgradeError,
  createLogger,
  isCommandSuccessful,
  loadConfig,
  optionalField,
  redactSecrets,
  spawnCommand,
  type Logger,
  type UpgradeResult,
} from '@openupgrade/core';
import { createProvider } from '@openupgrade/ai-engine';
import {
  NpmRegistryClient,
  analyzeProject,
  detectUpdates,
  detectionOptionsFromConfig,
} from '@openupgrade/dependency-engine';
import { createExecutor } from '@openupgrade/executor';
import { GitClient } from '@openupgrade/git-engine';
import {
  GitHubClient,
  buildAuthenticatedPushUrl,
  type RepositoryRef,
} from '@openupgrade/github-engine';
import { publishUpgrade, runUpgradeWorkflow } from '@openupgrade/orchestrator';

export interface RepositoryRunOptions {
  readonly ref: RepositoryRef;
  /** Installation token, scoped to this repository. */
  readonly token: string;
  /** Restrict the run to a single package. */
  readonly packageName?: string;
  /** Maximum packages upgraded in one run. */
  readonly limit?: number;
  readonly logger?: Logger;
}

/** Shallow-clones a repository into a temporary directory. */
async function cloneRepository(ref: RepositoryRef, token: string, logger: Logger): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'openupgrade-'));
  logger.info(`Cloning ${ref.owner}/${ref.repo}`);

  const result = await spawnCommand({
    command: 'git',
    args: ['clone', '--depth', '1', buildAuthenticatedPushUrl(ref, token), directory],
    timeoutMs: 300_000,
  });

  if (!isCommandSuccessful(result)) {
    await rm(directory, { recursive: true, force: true });
    throw new OpenUpgradeError(
      'CLONE_FAILED',
      redactSecrets(`Cannot clone ${ref.owner}/${ref.repo}: ${result.stderr.trim()}`, [token]),
    );
  }

  return directory;
}

/**
 * Runs upgrades for one repository and opens the resulting pull requests.
 *
 * The clone lives in a temporary directory that is always removed, so a failed
 * run leaves nothing behind on the host.
 */
export async function runUpgradesForRepository(
  options: RepositoryRunOptions,
): Promise<readonly UpgradeResult[]> {
  const logger = options.logger ?? createLogger({ level: 'info' });
  const workspace = await cloneRepository(options.ref, options.token, logger);
  const results: UpgradeResult[] = [];

  try {
    const analysis = await analyzeProject(workspace);
    const config = await loadConfig(workspace);
    const provider = createProvider(config.model);

    const updates = await detectUpdates(
      analysis,
      new NpmRegistryClient(),
      detectionOptionsFromConfig(config.upgrade),
    );
    const selected = (
      options.packageName === undefined
        ? updates
        : updates.filter((update) => update.name === options.packageName)
    ).slice(0, options.limit ?? 1);

    const git = new GitClient({ root: workspace, secrets: [options.token] });
    const baseBranch = await git.currentBranch();

    for (const update of selected) {
      const executor = createExecutor({ root: workspace, config: config.execution, logger });
      try {
        const result = await runUpgradeWorkflow({
          analysis,
          update,
          config,
          provider,
          executor,
          logger,
        });

        results.push(
          result.outcome === 'succeeded'
            ? await publishUpgrade({
                result,
                git,
                logger,
                github: {
                  client: new GitHubClient({ token: options.token }),
                  token: options.token,
                  remote: `${options.ref.owner}/${options.ref.repo}`,
                },
              })
            : result,
        );
      } catch (error) {
        logger.error(
          `Upgrade of ${update.name} failed: ${
            error instanceof Error ? redactSecrets(error.message, [options.token]) : 'unknown error'
          }`,
        );
      } finally {
        await executor.dispose();
        await git.resetHard().catch(() => undefined);
        await git.checkout(baseBranch).catch(() => undefined);
      }
    }

    return results;
  } finally {
    await rm(workspace, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Options accepted by a `repository_dispatch` payload. */
export function parseRunRequest(payload: Record<string, unknown>): {
  readonly packageName?: string;
  readonly limit?: number;
} {
  const clientPayload = payload['client_payload'];
  if (typeof clientPayload !== 'object' || clientPayload === null) {
    return {};
  }
  const record = clientPayload as Record<string, unknown>;
  const packageName = typeof record['package'] === 'string' ? record['package'] : undefined;
  const limit = typeof record['limit'] === 'number' ? record['limit'] : undefined;

  return { ...optionalField('packageName', packageName), ...optionalField('limit', limit) };
}
