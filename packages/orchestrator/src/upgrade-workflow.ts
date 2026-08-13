import {
  createLogger,
  optionalField,
  type DependencyUpdate,
  type Logger,
  type MigrationKnowledge,
  type ModelUsage,
  type OpenUpgradeConfig,
  type ProjectAnalysis,
  type UpgradeResult,
  type ValidationReport,
} from '@openupgrade/core';
import {
  FileChangeRecorder,
  ToolRegistry,
  analyzeMigration,
  createCommandTools,
  createFileTools,
  runCodeMigration,
  runRepair,
  type ModelProvider,
} from '@openupgrade/ai-engine';
import { MigrationSourceCollector } from '@openupgrade/dependency-engine';
import { formatValidationFailure, runValidation, type ExecutionProvider } from './deps.js';
import { bumpManifestDependency } from './manifest-update.js';

export interface UpgradeWorkflowOptions {
  readonly analysis: ProjectAnalysis;
  readonly update: DependencyUpdate;
  readonly config: OpenUpgradeConfig;
  readonly provider: ModelProvider;
  readonly executor: ExecutionProvider;
  readonly sourceCollector?: MigrationSourceCollector;
  readonly logger?: Logger;
  /** When true, changes are described but never written or committed. */
  readonly dryRun?: boolean;
}

function mergeUsage(
  left: ModelUsage | undefined,
  right: ModelUsage | undefined,
): ModelUsage | undefined {
  if (left === undefined) {
    return right;
  }
  if (right === undefined) {
    return left;
  }
  return {
    provider: left.provider,
    model: left.model,
    requests: left.requests + right.requests,
    inputTokens: (left.inputTokens ?? 0) + (right.inputTokens ?? 0),
    outputTokens: (left.outputTokens ?? 0) + (right.outputTokens ?? 0),
  };
}

/**
 * Runs one dependency upgrade end to end, inside the sandbox.
 *
 * The sequence is deliberate: the version bump and every verification step are
 * deterministic, and the model is only ever asked to change source code between
 * them. A run that cannot be validated never produces a commit.
 */
export async function runUpgradeWorkflow(options: UpgradeWorkflowOptions): Promise<UpgradeResult> {
  const logger = options.logger ?? createLogger({ level: 'silent' });
  const { analysis, update, config } = options;
  const dryRun = options.dryRun ?? false;
  const recorder = new FileChangeRecorder();
  let usage: ModelUsage | undefined;

  const finish = (
    outcome: UpgradeResult['outcome'],
    extra: Partial<UpgradeResult> = {},
  ): UpgradeResult => ({
    update,
    outcome,
    risk: update.risk,
    changes: recorder.list(),
    repairAttempts: 0,
    ...optionalField('usage', usage),
    ...extra,
  });

  // Phase 3: understand the upgrade before touching anything.
  logger.info(`Collecting migration evidence for ${update.name}`);
  const collector = options.sourceCollector ?? new MigrationSourceCollector();
  let migration: MigrationKnowledge | undefined;
  try {
    const sources = await collector.collect(update);
    migration = await analyzeMigration({
      provider: options.provider,
      update,
      sources,
      maxOutputTokens: config.model.maxOutputTokens,
    });
  } catch (error) {
    logger.warn(
      `Migration analysis failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  // The sandbox is created before anything is written, so an unavailable
  // executor cannot leave the project with a bumped manifest it never installed.
  await options.executor.prepare();

  // Phase 2 applied deterministically: the manifest edit is never model driven.
  logger.info(`Updating package.json to ${update.name}@${update.targetVersion}`);
  await bumpManifestDependency(analysis.root, update.name, update.kind, update.targetVersion);

  // Phase 5: install the new version in the sandbox before any code changes, so
  // the agent inspects the real package.
  const install = await runValidation({
    executor: options.executor,
    analysis,
    steps: ['install'],
    logger,
  });
  if (!install.passed) {
    return finish('validation-failed', {
      validation: install,
      ...optionalField('migration', migration),
      message: `Installing ${update.name}@${update.targetVersion} failed.`,
    });
  }

  // Phase 6: the agent applies source changes through tools only.
  const tools = new ToolRegistry([
    ...createFileTools({ root: analysis.root, recorder, dryRun }),
    ...createCommandTools({ executor: options.executor, analysis }),
  ]);

  logger.info(`Applying source changes for ${update.name}`);
  const migrationRun = await runCodeMigration({
    provider: options.provider,
    tools,
    analysis,
    update,
    maxSteps: config.upgrade.maxAgentSteps,
    temperature: config.model.temperature,
    maxOutputTokens: config.model.maxOutputTokens,
    logger,
    ...optionalField('knowledge', migration),
  });
  usage = mergeUsage(usage, migrationRun.usage);

  if (dryRun) {
    return finish('dry-run', {
      ...optionalField('migration', migration),
      message: migrationRun.finalMessage,
    });
  }

  // Phase 7: deterministic verification, with a bounded repair loop.
  let validation: ValidationReport = await runValidation({
    executor: options.executor,
    analysis,
    steps: ['typecheck', 'lint', 'test', 'build', 'audit'],
    logger,
  });

  let repairAttempts = 0;
  while (!validation.passed && repairAttempts < config.upgrade.maxRepairAttempts) {
    repairAttempts += 1;
    logger.warn(
      `Validation failed, repair attempt ${String(repairAttempts)} of ${String(config.upgrade.maxRepairAttempts)}`,
    );

    const repairRun = await runRepair({
      provider: options.provider,
      tools,
      analysis,
      update,
      attempt: repairAttempts,
      maxAttempts: config.upgrade.maxRepairAttempts,
      failureOutput: formatValidationFailure(validation),
      maxSteps: config.upgrade.maxAgentSteps,
      temperature: config.model.temperature,
      maxOutputTokens: config.model.maxOutputTokens,
      logger,
    });
    usage = mergeUsage(usage, repairRun.usage);

    validation = await runValidation({
      executor: options.executor,
      analysis,
      steps: ['typecheck', 'lint', 'test', 'build', 'audit'],
      logger,
    });
  }

  if (!validation.passed) {
    return finish('validation-failed', {
      validation,
      repairAttempts,
      ...optionalField('migration', migration),
      message: `Validation still fails after ${String(repairAttempts)} repair attempt(s). No pull request was created.`,
    });
  }

  logger.info(`Validation passed for ${update.name}@${update.targetVersion}`);
  return finish('succeeded', {
    validation,
    repairAttempts,
    ...optionalField('migration', migration),
    message: migrationRun.finalMessage,
  });
}
