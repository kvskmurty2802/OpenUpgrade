import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import {
  createLogger,
  isRecord,
  optionalField,
  readJsonFile,
  readString,
  type Logger,
  type OpenUpgradeConfig,
} from '@openupgrade/core';
import { createProvider } from '@openupgrade/ai-engine';
import {
  NpmRegistryClient,
  analyzeProject,
  buildUpdate,
  collectDeclaredDependencies,
} from '@openupgrade/dependency-engine';
import { createExecutor } from '@openupgrade/executor';
import { runUpgradeWorkflow } from '@openupgrade/orchestrator';
import type { BenchmarkCase, BenchmarkCaseResult, BenchmarkReport } from './types.js';

export interface BenchmarkOptions {
  readonly cases: readonly BenchmarkCase[];
  /** Directory the case `project` paths resolve against. */
  readonly baseDirectory: string;
  readonly config: OpenUpgradeConfig;
  readonly logger?: Logger;
}

/** Reads a benchmark case file, ignoring entries that are not well formed. */
export async function loadBenchmarkCases(path: string): Promise<{
  readonly cases: readonly BenchmarkCase[];
  readonly baseDirectory: string;
}> {
  const payload = await readJsonFile(path);
  const entries = Array.isArray(payload) ? payload : [];

  const cases = entries.filter(isRecord).flatMap((entry) => {
    const id = readString(entry, 'id');
    const project = readString(entry, 'project');
    const packageName = readString(entry, 'packageName');
    const fromVersion = readString(entry, 'fromVersion');
    const toVersion = readString(entry, 'toVersion');

    return id === undefined ||
      project === undefined ||
      packageName === undefined ||
      fromVersion === undefined ||
      toVersion === undefined
      ? []
      : [{ id, project, packageName, fromVersion, toVersion }];
  });

  return { cases, baseDirectory: dirname(resolve(path)) };
}

/**
 * Runs one benchmark case against a throwaway copy of its fixture.
 *
 * The fixture is copied rather than used in place so a case can never leave the
 * repository dirty, and repeated runs start from identical state.
 */
export async function runBenchmarkCase(
  benchmarkCase: BenchmarkCase,
  options: BenchmarkOptions,
): Promise<BenchmarkCaseResult> {
  const logger = options.logger ?? createLogger({ level: 'silent' });
  const startedAt = Date.now();
  const workspace = await mkdtemp(join(tmpdir(), `openupgrade-bench-${benchmarkCase.id}-`));

  const failure = (error: string): BenchmarkCaseResult => ({
    id: benchmarkCase.id,
    packageName: benchmarkCase.packageName,
    outcome: 'aborted',
    succeeded: false,
    filesChanged: 0,
    repairAttempts: 0,
    modelRequests: 0,
    durationMs: Date.now() - startedAt,
    error,
  });

  try {
    await cp(resolve(options.baseDirectory, benchmarkCase.project), workspace, {
      recursive: true,
    });

    const analysis = await analyzeProject(workspace);
    const declared = collectDeclaredDependencies(analysis.manifest).find(
      (dependency) => dependency.name === benchmarkCase.packageName,
    );
    if (declared === undefined) {
      return failure(`${benchmarkCase.packageName} is not declared by the fixture`);
    }

    const packument = await new NpmRegistryClient().getPackument(benchmarkCase.packageName);
    const detected = buildUpdate(declared, packument);
    if (detected === undefined) {
      return failure(`No update was detected for ${benchmarkCase.packageName}`);
    }

    // Pin the case to the version it documents, not simply "latest".
    const update = {
      ...detected,
      targetVersion: benchmarkCase.toVersion,
    };

    const executor = createExecutor({
      root: workspace,
      config: options.config.execution,
      logger,
    });

    try {
      const result = await runUpgradeWorkflow({
        analysis,
        update,
        config: options.config,
        provider: createProvider(options.config.model),
        executor,
        logger,
      });

      return {
        id: benchmarkCase.id,
        packageName: benchmarkCase.packageName,
        outcome: result.outcome,
        succeeded: result.outcome === 'succeeded',
        filesChanged: result.changes.length,
        repairAttempts: result.repairAttempts,
        modelRequests: result.usage?.requests ?? 0,
        durationMs: Date.now() - startedAt,
        ...optionalField('validation', result.validation),
      };
    } finally {
      await executor.dispose();
    }
  } catch (error) {
    return failure(error instanceof Error ? error.message : String(error));
  } finally {
    await rm(workspace, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Runs every case sequentially and summarises the outcome. */
export async function runBenchmark(options: BenchmarkOptions): Promise<BenchmarkReport> {
  const startedAt = Date.now();
  const results: BenchmarkCaseResult[] = [];

  for (const benchmarkCase of options.cases) {
    options.logger?.info(`Running benchmark case ${benchmarkCase.id}`);
    results.push(await runBenchmarkCase(benchmarkCase, options));
  }

  const succeeded = results.filter((result) => result.succeeded).length;

  return {
    results,
    total: results.length,
    succeeded,
    successRate: results.length === 0 ? 0 : succeeded / results.length,
    durationMs: Date.now() - startedAt,
  };
}
