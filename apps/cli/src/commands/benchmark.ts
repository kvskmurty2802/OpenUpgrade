import { loadConfig, optionalField, type ExecutionProviderName } from '@openupgrade/core';
import { formatBenchmarkReport, loadBenchmarkCases, runBenchmark } from '@openupgrade/benchmark';
import { createCliLogger, type CliIo } from '../io.js';

export interface BenchmarkCommandOptions {
  /** Path to the benchmark case file. */
  readonly casesPath: string;
  readonly io: CliIo;
  readonly executor?: ExecutionProviderName;
  readonly json?: boolean;
  readonly verbose?: boolean;
}

/** Runs the benchmark suite and prints a summary. */
export async function runBenchmarkCommand(options: BenchmarkCommandOptions): Promise<number> {
  const logger = createCliLogger(options.io, options.verbose === true ? 'debug' : 'info');
  const { cases, baseDirectory } = await loadBenchmarkCases(options.casesPath);

  if (cases.length === 0) {
    options.io.stderr(`No benchmark cases were found in ${options.casesPath}.`);
    return 1;
  }

  const loaded = await loadConfig(process.cwd());
  const config =
    options.executor === undefined
      ? loaded
      : { ...loaded, execution: { ...loaded.execution, provider: options.executor } };

  const report = await runBenchmark({ cases, baseDirectory, config, logger });

  options.io.stdout(
    options.json === true ? JSON.stringify(report, null, 2) : formatBenchmarkReport(report),
  );

  return report.succeeded === report.total ? 0 : 1;
}

/** Re-exported so the option shape stays close to its consumer. */
export type { ExecutionProviderName };

export const BENCHMARK_DEFAULT_CASES = 'benchmarks/cases.json';

/** Builds the options object, filling in defaults. */
export function benchmarkOptions(
  io: CliIo,
  input: {
    readonly casesPath?: string;
    readonly executor?: ExecutionProviderName;
    readonly json?: boolean;
    readonly verbose?: boolean;
  },
): BenchmarkCommandOptions {
  return {
    io,
    casesPath: input.casesPath ?? BENCHMARK_DEFAULT_CASES,
    ...optionalField('executor', input.executor),
    ...optionalField('json', input.json),
    ...optionalField('verbose', input.verbose),
  };
}
