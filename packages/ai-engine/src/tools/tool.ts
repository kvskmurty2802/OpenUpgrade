import { OpenUpgradeError } from '@openupgrade/core';
import type { ToolCall, ToolDefinition } from '../providers/types.js';

/** A capability exposed to the model. The model can do nothing else. */
export interface AgentTool {
  readonly definition: ToolDefinition;
  /** Returns the text handed back to the model. */
  execute(args: Readonly<Record<string, unknown>>): Promise<string>;
}

export interface ToolExecution {
  readonly content: string;
  readonly isError: boolean;
}

/** Reads a required string argument, failing with a message the model can act on. */
export function requireStringArg(args: Readonly<Record<string, unknown>>, name: string): string {
  const value = args[name];
  if (typeof value !== 'string') {
    throw new OpenUpgradeError('INVALID_TOOL_ARGUMENT', `"${name}" must be a string`);
  }
  return value;
}

/** Reads an optional string argument. */
export function optionalStringArg(
  args: Readonly<Record<string, unknown>>,
  name: string,
): string | undefined {
  const value = args[name];
  return typeof value === 'string' ? value : undefined;
}

/** Reads an optional string-array argument, ignoring non-string entries. */
export function stringArrayArg(
  args: Readonly<Record<string, unknown>>,
  name: string,
): readonly string[] {
  const value = args[name];
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

/**
 * Dispatches tool calls by name.
 *
 * Tool failures are returned as error results rather than thrown: the model is
 * expected to read the message and correct itself, and an exception here would
 * abandon an otherwise recoverable run.
 */
export class ToolRegistry {
  readonly #tools: ReadonlyMap<string, AgentTool>;

  constructor(tools: readonly AgentTool[]) {
    this.#tools = new Map(tools.map((tool) => [tool.definition.name, tool]));
  }

  definitions(): readonly ToolDefinition[] {
    return [...this.#tools.values()].map((tool) => tool.definition);
  }

  has(name: string): boolean {
    return this.#tools.has(name);
  }

  async execute(call: ToolCall): Promise<ToolExecution> {
    const tool = this.#tools.get(call.name);
    if (tool === undefined) {
      return {
        content: `Unknown tool "${call.name}". Available tools: ${[...this.#tools.keys()].join(', ')}`,
        isError: true,
      };
    }

    try {
      return { content: await tool.execute(call.arguments), isError: false };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: `Tool "${call.name}" failed: ${message}`, isError: true };
    }
  }
}
