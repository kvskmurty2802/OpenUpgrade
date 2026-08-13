import {
  VALIDATION_STEP_ORDER,
  createLogger,
  failedSteps,
  isCommandSuccessful,
  type CommandRequest,
  type ExecutionProvider,
  type Logger,
  type ProjectAnalysis,
  type ValidationReport,
  type ValidationStepName,
  type ValidationStepResult,
} from '@openupgrade/core';

/**
 * Script names accepted for each step, in priority order.
 *
 * `install` and `audit` are driven by npm directly and need no script.
 */
const STEP_SCRIPTS: Readonly<Record<ValidationStepName, readonly string[]>> = {
  install: [],
  typecheck: ['typecheck', 'type-check', 'tsc'],
  lint: ['lint'],
  test: ['test'],
  build: ['build'],
  audit: [],
};

/**
 * `audit` reports known vulnerabilities but does not gate a pull request: an
 * advisory in an unrelated transitive dependency must not block an upgrade that
 * is otherwise green.
 */
const NON_GATING_STEPS: ReadonlySet<ValidationStepName> = new Set(['audit']);

export interface ValidationOptions {
  readonly executor: ExecutionProvider;
  readonly analysis: ProjectAnalysis;
  /** Steps to run. Defaults to the full ordered set. */
  readonly steps?: readonly ValidationStepName[];
  readonly logger?: Logger;
  readonly timeoutMs?: number;
}

/** Resolves the script a step should run, when the project defines one. */
export function resolveStepScript(
  analysis: ProjectAnalysis,
  step: ValidationStepName,
): string | undefined {
  return STEP_SCRIPTS[step].find((name) => analysis.scripts[name] !== undefined);
}

function buildRequest(
  analysis: ProjectAnalysis,
  step: ValidationStepName,
): CommandRequest | undefined {
  if (step === 'install') {
    // `npm ci` requires a lock file and is reproducible; fall back when absent.
    return analysis.lockFile === undefined
      ? { command: 'npm', args: ['install'] }
      : { command: 'npm', args: ['ci'] };
  }

  if (step === 'audit') {
    return { command: 'npm', args: ['audit', '--audit-level=high'] };
  }

  const script = resolveStepScript(analysis, step);
  return script === undefined ? undefined : { command: 'npm', args: ['run', script] };
}

/**
 * Runs the deterministic checks that gate every pull request.
 *
 * Execution stops at the first gating failure: later steps would report noise
 * caused by the first one, and the agent repairs one failure at a time.
 */
export async function runValidation(options: ValidationOptions): Promise<ValidationReport> {
  const logger = options.logger ?? createLogger({ level: 'silent' });
  const steps = options.steps ?? VALIDATION_STEP_ORDER;
  const startedAt = Date.now();
  const results: ValidationStepResult[] = [];

  for (const step of steps) {
    const request = buildRequest(options.analysis, step);

    if (request === undefined) {
      logger.debug(`Validation step "${step}" skipped: no script defined`);
      results.push({ name: step, skipped: true, passed: true });
      continue;
    }

    logger.info(`Running validation step "${step}"`);
    const result = await options.executor.run(
      options.timeoutMs === undefined ? request : { ...request, timeoutMs: options.timeoutMs },
    );
    const passed = isCommandSuccessful(result);
    results.push({ name: step, skipped: false, passed, result });

    if (!passed && !NON_GATING_STEPS.has(step)) {
      logger.warn(`Validation step "${step}" failed`);
      break;
    }
  }

  const report: ValidationReport = {
    passed: results.every((step) => step.skipped || step.passed || NON_GATING_STEPS.has(step.name)),
    steps: results,
    durationMs: Date.now() - startedAt,
  };

  return report;
}

/** Compact failure text handed to the repair agent. */
export function formatValidationFailure(report: ValidationReport): string {
  const failures = failedSteps(report).filter((step) => !NON_GATING_STEPS.has(step.name));

  return failures
    .map((step) => {
      const result = step.result;
      if (result === undefined) {
        return `Step "${step.name}" failed.`;
      }
      const output = [result.stdout, result.stderr].join('\n').trim();
      // The tail carries the actual error; the head is usually npm preamble.
      return `Step "${step.name}" failed with exit code ${String(result.exitCode)}:\n${output.slice(-6_000)}`;
    })
    .join('\n\n');
}
