import type { CommandResult } from './execution.js';

/** Deterministic checks that gate every pull request. */
export type ValidationStepName = 'install' | 'typecheck' | 'lint' | 'test' | 'build' | 'audit';

export const VALIDATION_STEP_ORDER: readonly ValidationStepName[] = [
  'install',
  'typecheck',
  'lint',
  'test',
  'build',
  'audit',
];

export interface ValidationStepResult {
  readonly name: ValidationStepName;
  /** True when the project defines no script for this step. */
  readonly skipped: boolean;
  readonly passed: boolean;
  /** Absent for skipped steps. */
  readonly result?: CommandResult;
}

export interface ValidationReport {
  /** True only when every executed step passed. Skipped steps never fail a run. */
  readonly passed: boolean;
  readonly steps: readonly ValidationStepResult[];
  readonly durationMs: number;
}

/** The steps that actually ran and failed. */
export function failedSteps(report: ValidationReport): readonly ValidationStepResult[] {
  return report.steps.filter((step) => !step.skipped && !step.passed);
}
