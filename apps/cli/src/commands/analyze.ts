import { loadConfig } from '@openupgrade/core';
import {
  NpmRegistryClient,
  analyzeProject,
  detectUpdates,
  detectionOptionsFromConfig,
  formatProjectAnalysis,
  formatUpdates,
} from '@openupgrade/dependency-engine';
import type { CliIo } from '../io.js';

export interface AnalyzeOptions {
  readonly path: string;
  readonly io: CliIo;
  /** Skip registry lookups and report the project only. */
  readonly offline?: boolean;
  readonly json?: boolean;
}

/**
 * Reports what a project is and which dependencies have updates.
 *
 * Read-only: nothing is installed, executed or written.
 */
export async function runAnalyze(options: AnalyzeOptions): Promise<number> {
  const analysis = await analyzeProject(options.path);
  const config = await loadConfig(analysis.root);

  const updates =
    options.offline === true
      ? []
      : await detectUpdates(
          analysis,
          new NpmRegistryClient(),
          detectionOptionsFromConfig(config.upgrade),
        );

  if (options.json === true) {
    options.io.stdout(JSON.stringify({ analysis, updates }, null, 2));
    return 0;
  }

  options.io.stdout(
    formatProjectAnalysis(analysis, options.offline === true ? undefined : updates.length),
  );

  if (updates.length > 0) {
    options.io.stdout('');
    options.io.stdout('Available updates');
    options.io.stdout('');
    options.io.stdout(formatUpdates(updates));
  }

  return 0;
}
