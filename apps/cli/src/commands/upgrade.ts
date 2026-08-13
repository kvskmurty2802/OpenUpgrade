import {
  loadConfig,
  optionalField,
  type DependencyUpdate,
  type ExecutionProviderName,
  type ModelProviderName,
  type OpenUpgradeConfig,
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
import { GitHubClient } from '@openupgrade/github-engine';
import { publishUpgrade, runUpgradeWorkflow } from '@openupgrade/orchestrator';
import { createCliLogger, type CliIo } from '../io.js';

export interface UpgradeCommandOptions {
  readonly path: string;
  readonly io: CliIo;
  /** Restrict the run to a single package. */
  readonly packageName?: string;
  readonly dryRun?: boolean;
  /** Commit the upgrade but do not open a pull request. */
  readonly noPullRequest?: boolean;
  readonly limit?: number;
  readonly provider?: ModelProviderName;
  readonly model?: string;
  readonly executor?: ExecutionProviderName;
  readonly verbose?: boolean;
}

function applyOverrides(
  config: OpenUpgradeConfig,
  options: UpgradeCommandOptions,
): OpenUpgradeConfig {
  return {
    ...config,
    model: {
      ...config.model,
      ...optionalField('provider', options.provider),
      ...optionalField('model', options.model),
    },
    execution: {
      ...config.execution,
      ...optionalField('provider', options.executor),
    },
  };
}

function formatOutcome(result: UpgradeResult): string {
  const from = result.update.currentVersion ?? result.update.currentRange;
  const header = `${result.update.name} ${from} -> ${result.update.targetVersion}: ${result.outcome}`;

  const lines = [header];
  if (result.changes.length > 0) {
    lines.push(
      '',
      'Changed:',
      ...result.changes.map((change) => `  ${change.path} — ${change.reason}`),
    );
  }
  if (result.message !== undefined && result.message.trim() !== '') {
    lines.push('', result.message.trim());
  }
  if (result.pullRequestUrl !== undefined) {
    lines.push('', `Pull request: ${result.pullRequestUrl}`);
  } else if (result.branch !== undefined) {
    lines.push('', `Committed on branch ${result.branch}`);
  }
  return lines.join('\n');
}

function selectUpdates(
  updates: readonly DependencyUpdate[],
  options: UpgradeCommandOptions,
): readonly DependencyUpdate[] {
  if (options.packageName !== undefined) {
    return updates.filter((update) => update.name === options.packageName);
  }
  return options.limit === undefined ? updates : updates.slice(0, options.limit);
}

/**
 * Upgrades one or more dependencies end to end.
 *
 * Each package gets its own branch and pull request. The working tree must be
 * clean to start, and is returned to the original branch afterwards, so a
 * failed upgrade never leaves the repository in a surprising state.
 */
export async function runUpgradeCommand(options: UpgradeCommandOptions): Promise<number> {
  const { io } = options;
  const logger = createCliLogger(io, options.verbose === true ? 'debug' : 'info');

  const analysis = await analyzeProject(options.path);
  const config = applyOverrides(await loadConfig(analysis.root), options);

  const git = new GitClient({ root: analysis.root });
  const isRepository = await git.isRepository();
  const baseBranch = isRepository ? await git.currentBranch() : undefined;

  if (isRepository && options.dryRun !== true && (await git.hasChanges())) {
    io.stderr('The working tree has uncommitted changes. Commit or stash them first.');
    return 1;
  }

  const updates = await detectUpdates(
    analysis,
    new NpmRegistryClient(),
    detectionOptionsFromConfig(config.upgrade),
  );
  const selected = selectUpdates(updates, options);

  if (selected.length === 0) {
    io.stdout(
      options.packageName === undefined
        ? 'No dependency updates are available.'
        : `No update is available for ${options.packageName}.`,
    );
    return 0;
  }

  const provider = createProvider(config.model);
  const token = process.env['GITHUB_TOKEN'];
  if (token === undefined && options.dryRun !== true && options.noPullRequest !== true) {
    io.stderr('GITHUB_TOKEN is not set: changes will be committed but no pull request opened.');
  }

  let failures = 0;

  for (const update of selected) {
    const executor = createExecutor({ root: analysis.root, config: config.execution, logger });

    try {
      const result = await runUpgradeWorkflow({
        analysis,
        update,
        config,
        provider,
        executor,
        logger,
        ...optionalField('dryRun', options.dryRun),
      });

      const published =
        result.outcome === 'succeeded' && options.dryRun !== true && isRepository
          ? await publishUpgrade({
              result,
              git,
              logger,
              ...(token === undefined || options.noPullRequest === true
                ? {}
                : { github: { client: new GitHubClient({ token }), token } }),
            })
          : result;

      io.stdout('');
      io.stdout(formatOutcome(published));
      if (published.outcome !== 'succeeded' && published.outcome !== 'dry-run') {
        failures += 1;
      }
    } catch (error) {
      failures += 1;
      io.stderr(`${update.name}: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      await executor.dispose();
      if (isRepository && baseBranch !== undefined) {
        // Return to the starting point so the next package branches from it.
        await git.resetHard().catch(() => undefined);
        await git.checkout(baseBranch).catch(() => undefined);
      }
    }
  }

  return failures === 0 ? 0 : 1;
}
