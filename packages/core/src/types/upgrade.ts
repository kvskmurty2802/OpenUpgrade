import type { DependencyUpdate, RiskLevel } from './dependency.js';
import type { MigrationKnowledge } from './migration.js';
import type { ValidationReport } from './validation.js';

/** A file the agent changed, with the reason it gave. */
export interface FileChange {
  /** Path relative to the project root, always POSIX separated. */
  readonly path: string;
  readonly reason: string;
}

/** Why an upgrade run ended. */
export type UpgradeOutcome =
  'succeeded' | 'validation-failed' | 'no-changes' | 'dry-run' | 'aborted';

export interface ModelUsage {
  readonly provider: string;
  readonly model: string;
  readonly requests: number;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
}

/** The complete record of one dependency upgrade attempt. */
export interface UpgradeResult {
  readonly update: DependencyUpdate;
  readonly outcome: UpgradeOutcome;
  readonly risk: RiskLevel;
  readonly migration?: MigrationKnowledge;
  readonly changes: readonly FileChange[];
  readonly validation?: ValidationReport;
  /** Number of AI repair attempts consumed, never above the configured maximum. */
  readonly repairAttempts: number;
  readonly usage?: ModelUsage;
  readonly branch?: string;
  readonly pullRequestUrl?: string;
  /** Human readable explanation, always populated for non-successful outcomes. */
  readonly message?: string;
}
