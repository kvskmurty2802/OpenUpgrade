import { createLogger, type Logger, type ModelUsage } from '@openupgrade/core';
import type {
  ChatMessage,
  CompletionResponse,
  ModelProvider,
  ToolCall,
} from '../providers/types.js';
import type { ToolRegistry } from '../tools/tool.js';

export interface AgentOptions {
  readonly provider: ModelProvider;
  readonly tools: ToolRegistry;
  /** Hard cap on tool-calling iterations. Reaching it ends the run. */
  readonly maxSteps: number;
  readonly temperature?: number;
  readonly maxOutputTokens?: number;
  readonly logger?: Logger;
}

export interface AgentRunResult {
  /** The assistant's closing message. */
  readonly finalMessage: string;
  /** Number of model round trips consumed. */
  readonly steps: number;
  /** True when the run ended because `maxSteps` was reached. */
  readonly exhausted: boolean;
  readonly toolCalls: readonly ToolCall[];
  readonly usage: ModelUsage;
  /** Full transcript, useful for debugging and for the benchmark harness. */
  readonly messages: readonly ChatMessage[];
}

/**
 * Runs a model against a fixed tool set until it stops calling tools.
 *
 * The agent has no capability beyond the registry it is given: it cannot reach
 * the shell, the network or the filesystem except through a tool.
 */
export class Agent {
  readonly #options: AgentOptions;
  readonly #logger: Logger;

  constructor(options: AgentOptions) {
    this.#options = options;
    this.#logger = options.logger ?? createLogger({ level: 'silent' });
  }

  async run(systemPrompt: string, userPrompt: string): Promise<AgentRunResult> {
    const messages: ChatMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];
    const executedCalls: ToolCall[] = [];
    const usage: { requests: number; inputTokens: number; outputTokens: number } = {
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
    };

    for (let step = 1; step <= this.#options.maxSteps; step += 1) {
      const response = await this.#complete(messages);
      usage.requests += 1;
      usage.inputTokens += response.usage?.inputTokens ?? 0;
      usage.outputTokens += response.usage?.outputTokens ?? 0;

      messages.push(response.message);

      if (response.message.toolCalls.length === 0) {
        this.#logger.debug(`Agent finished after ${String(step)} step(s)`);
        return this.#result(response.message.content, step, false, executedCalls, usage, messages);
      }

      for (const call of response.message.toolCalls) {
        this.#logger.debug(`Tool call: ${call.name}`);
        executedCalls.push(call);
        const execution = await this.#options.tools.execute(call);
        messages.push({
          role: 'tool',
          toolCallId: call.id,
          name: call.name,
          content: execution.content,
          isError: execution.isError,
        });
      }
    }

    this.#logger.warn(`Agent stopped after reaching ${String(this.#options.maxSteps)} steps`);
    return this.#result(
      'The agent reached its step limit before finishing.',
      this.#options.maxSteps,
      true,
      executedCalls,
      usage,
      messages,
    );
  }

  async #complete(messages: readonly ChatMessage[]): Promise<CompletionResponse> {
    const tools = this.#options.tools.definitions();
    return this.#options.provider.complete({
      messages,
      ...(tools.length === 0 ? {} : { tools }),
      ...(this.#options.temperature === undefined
        ? {}
        : { temperature: this.#options.temperature }),
      ...(this.#options.maxOutputTokens === undefined
        ? {}
        : { maxOutputTokens: this.#options.maxOutputTokens }),
    });
  }

  #result(
    finalMessage: string,
    steps: number,
    exhausted: boolean,
    toolCalls: readonly ToolCall[],
    usage: { requests: number; inputTokens: number; outputTokens: number },
    messages: readonly ChatMessage[],
  ): AgentRunResult {
    const modelUsage: ModelUsage = {
      provider: this.#options.provider.name,
      model: this.#options.provider.model,
      requests: usage.requests,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
    };
    return { finalMessage, steps, exhausted, toolCalls, usage: modelUsage, messages };
  }
}
