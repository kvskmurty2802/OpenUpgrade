import {
  redactSecrets,
  type CommandResult,
  type ExecutionProvider,
  type ProjectAnalysis,
} from '@openupgrade/core';
import { assertCommandAllowed } from './command-policy.js';
import { requireStringArg, stringArrayArg, type AgentTool } from './tool.js';

/** Output kept per command, so a noisy test run cannot flood the context. */
const MAX_OUTPUT_CHARS = 8_000;

export interface CommandToolsOptions {
  readonly executor: ExecutionProvider;
  readonly analysis: ProjectAnalysis;
  /** Values stripped from output before the model sees it. */
  readonly secrets?: readonly string[];
}

function tail(text: string): string {
  return text.length <= MAX_OUTPUT_CHARS
    ? text
    : `[earlier output truncated]\n${text.slice(-MAX_OUTPUT_CHARS)}`;
}

/** Renders a command result for the model, with secrets stripped. */
export function formatCommandResult(
  result: CommandResult,
  secrets: readonly string[] = [],
): string {
  const status = result.timedOut
    ? 'timed out'
    : result.exitCode === 0
      ? 'succeeded'
      : `failed with exit code ${String(result.exitCode)}`;

  const body = [
    `$ ${result.command} ${result.args.join(' ')}`,
    `Command ${status}.`,
    result.stdout.trim() === '' ? '' : `stdout:\n${tail(result.stdout)}`,
    result.stderr.trim() === '' ? '' : `stderr:\n${tail(result.stderr)}`,
  ]
    .filter((part) => part !== '')
    .join('\n\n');

  return redactSecrets(body, secrets);
}

function runCommandTool(options: CommandToolsOptions): AgentTool {
  return {
    definition: {
      name: 'run_command',
      description:
        'Run an allowed command inside the sandbox (npm, npx, node, tsc, eslint, prettier, vitest, jest, mocha). Never runs on the host.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Program to run, e.g. "npm"' },
          args: {
            type: 'array',
            description: 'Arguments, e.g. ["run", "build"]',
            items: { type: 'string' },
          },
        },
        required: ['command'],
        additionalProperties: false,
      },
    },
    execute: async (args) => {
      const command = requireStringArg(args, 'command');
      const commandArgs = stringArrayArg(args, 'args');
      assertCommandAllowed(command, commandArgs);

      const result = await options.executor.run({ command, args: commandArgs });
      return formatCommandResult(result, options.secrets ?? []);
    },
  };
}

function runTestsTool(options: CommandToolsOptions): AgentTool {
  return {
    definition: {
      name: 'run_tests',
      description: "Run the project's test script in the sandbox.",
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
    execute: async () => {
      if (options.analysis.scripts['test'] === undefined) {
        return 'The project defines no "test" script.';
      }
      const result = await options.executor.run({ command: 'npm', args: ['test'] });
      return formatCommandResult(result, options.secrets ?? []);
    },
  };
}

/** Command tools. Every execution goes through the configured sandbox. */
export function createCommandTools(options: CommandToolsOptions): readonly AgentTool[] {
  return [runCommandTool(options), runTestsTool(options)];
}
