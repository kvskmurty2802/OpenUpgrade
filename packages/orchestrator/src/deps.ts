/**
 * Re-exports the engine surfaces the workflow depends on.
 *
 * Keeping them behind one module makes the orchestrator's dependency footprint
 * explicit, and gives tests a single place to substitute an engine.
 */
export { formatValidationFailure, runValidation, createExecutor } from '@openupgrade/executor';
export type { ExecutionProvider } from '@openupgrade/core';
