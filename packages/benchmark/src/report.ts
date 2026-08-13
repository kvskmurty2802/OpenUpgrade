import type { BenchmarkReport } from './types.js';

function padRight(value: string, width: number): string {
  return value.length >= width ? value : value + ' '.repeat(width - value.length);
}

/** Renders a benchmark report as a fixed-width table. */
export function formatBenchmarkReport(report: BenchmarkReport): string {
  const header = [
    'OpenUpgrade Benchmark',
    '',
    `Cases: ${String(report.total)}`,
    `Succeeded: ${String(report.succeeded)}`,
    `Success rate: ${(report.successRate * 100).toFixed(1)}%`,
    `Duration: ${(report.durationMs / 1000).toFixed(1)}s`,
    '',
  ];

  if (report.results.length === 0) {
    return [...header, 'No cases were run.'].join('\n');
  }

  const rows = [
    [padRight('Case', 28), padRight('Outcome', 20), 'Files', 'Repairs', 'Requests', 'Time'].join(
      ' ',
    ),
    ...report.results.map((result) =>
      [
        padRight(result.id, 28),
        padRight(result.outcome, 20),
        padRight(String(result.filesChanged), 5),
        padRight(String(result.repairAttempts), 7),
        padRight(String(result.modelRequests), 8),
        `${(result.durationMs / 1000).toFixed(1)}s`,
      ].join(' '),
    ),
  ];

  return [...header, ...rows].join('\n');
}
