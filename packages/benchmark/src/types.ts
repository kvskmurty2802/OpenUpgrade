import type { UpgradeOutcome, ValidationReport } from '@openupgrade/core';

/** One migration the benchmark attempts. */
export interface BenchmarkCase {
  /** Stable identifier, e.g. `express-4-to-5`. */
  readonly id: string;
  /** Path to a fixture project, relative to the case file. */
  readonly project: string;
  readonly packageName: string;
  /** Version the fixture declares. */
  readonly fromVersion: string;
  /** Version the case upgrades to. */
  readonly toVersion: string;
}

export interface BenchmarkCaseResult {
  readonly id: string;
  readonly packageName: string;
  readonly outcome: UpgradeOutcome;
  /** True when validation passed and a pull request could have been opened. */
  readonly succeeded: boolean;
  readonly filesChanged: number;
  readonly repairAttempts: number;
  readonly modelRequests: number;
  readonly durationMs: number;
  readonly validation?: ValidationReport;
  readonly error?: string;
}

export interface BenchmarkReport {
  readonly results: readonly BenchmarkCaseResult[];
  readonly total: number;
  readonly succeeded: number;
  /** Successful cases as a fraction between 0 and 1. */
  readonly successRate: number;
  readonly durationMs: number;
}
