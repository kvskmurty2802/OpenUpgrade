import {
  optionalField,
  type DependencyUpdate,
  type MigrationKnowledge,
  type ProjectAnalysis,
} from '@openupgrade/core';
import type { Logger } from '@openupgrade/core';
import type { ModelProvider } from '../providers/types.js';
import type { ToolRegistry } from '../tools/tool.js';
import { Agent, type AgentRunResult } from './agent.js';
import { MIGRATION_SYSTEM_PROMPT, buildMigrationPrompt, buildRepairPrompt } from './prompts.js';

export interface MigrationAgentOptions {
  readonly provider: ModelProvider;
  readonly tools: ToolRegistry;
  readonly analysis: ProjectAnalysis;
  readonly maxSteps: number;
  readonly temperature?: number;
  readonly maxOutputTokens?: number;
  readonly logger?: Logger;
}

function createAgent(options: MigrationAgentOptions): Agent {
  return new Agent({
    provider: options.provider,
    tools: options.tools,
    maxSteps: options.maxSteps,
    ...optionalField('temperature', options.temperature),
    ...optionalField('maxOutputTokens', options.maxOutputTokens),
    ...optionalField('logger', options.logger),
  });
}

/** Applies the source changes one dependency upgrade requires. */
export async function runCodeMigration(
  options: MigrationAgentOptions & {
    readonly update: DependencyUpdate;
    readonly knowledge?: MigrationKnowledge;
  },
): Promise<AgentRunResult> {
  const prompt = buildMigrationPrompt({
    analysis: options.analysis,
    update: options.update,
    ...optionalField('knowledge', options.knowledge),
  });

  return createAgent(options).run(MIGRATION_SYSTEM_PROMPT, prompt);
}

/** Asks the agent to fix a failed validation, one attempt at a time. */
export async function runRepair(
  options: MigrationAgentOptions & {
    readonly update: DependencyUpdate;
    readonly attempt: number;
    readonly maxAttempts: number;
    readonly failureOutput: string;
  },
): Promise<AgentRunResult> {
  const prompt = buildRepairPrompt({
    update: options.update,
    attempt: options.attempt,
    maxAttempts: options.maxAttempts,
    failureOutput: options.failureOutput,
  });

  return createAgent(options).run(MIGRATION_SYSTEM_PROMPT, prompt);
}
