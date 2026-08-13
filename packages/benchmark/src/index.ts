export const PACKAGE_ID = '@openupgrade/benchmark';

export type { BenchmarkCase, BenchmarkCaseResult, BenchmarkReport } from './types.js';
export {
  loadBenchmarkCases,
  runBenchmark,
  runBenchmarkCase,
  type BenchmarkOptions,
} from './runner.js';
export { formatBenchmarkReport } from './report.js';
