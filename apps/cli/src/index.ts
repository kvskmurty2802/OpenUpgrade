export const PACKAGE_ID = '@openupgrade/cli';

export { EXIT_FAILURE, EXIT_SUCCESS, EXIT_USAGE_ERROR, buildProgram, run } from './cli.js';
export { createCliLogger, defaultIo, type CliIo } from './io.js';
export { runAnalyze, type AnalyzeOptions } from './commands/analyze.js';
export { runUpgradeCommand, type UpgradeCommandOptions } from './commands/upgrade.js';
export {
  BENCHMARK_DEFAULT_CASES,
  benchmarkOptions,
  runBenchmarkCommand,
  type BenchmarkCommandOptions,
} from './commands/benchmark.js';
export { readCliVersion } from './version.js';
