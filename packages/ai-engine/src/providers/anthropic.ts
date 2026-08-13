import { OpenUpgradeError, isRecord, readString } from '@openupgrade/core';
import { postJson } from './http.js';
import type {
  AssistantMessage,
  ChatMessage,
  CompletionRequest,
  CompletionResponse,
  ModelProvider,
  ToolCall,
  TokenUsage,
} from './types.js';

export const ANTHROPIC_DEFAULT_BASE_URL = 'https://api.anthropic.com/v1';
const ANTHROPIC_VERSION = '2023-06-01';

export interface AnthropicOptions {
  readonly model: string;
  readonly apiKey: string;
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

interface WireMessage {
  readonly role: 'user' | 'assistant';
  readonly content: readonly Record<string, unknown>[];
}

/**
 * Converts the neutral message list into Anthropic's content-block format.
 *
 * System messages are hoisted out (Anthropic takes them as a top-level field)
 * and consecutive tool results are merged into a single user turn.
 */
export function toAnthropicPayload(messages: readonly ChatMessage[]): {
  readonly system: string;
  readonly messages: readonly WireMessage[];
} {
  const system: string[] = [];
  const wire: WireMessage[] = [];

  for (const message of messages) {
    if (message.role === 'system') {
      system.push(message.content);
      continue;
    }

    if (message.role === 'tool') {
      const block = {
        type: 'tool_result',
        tool_use_id: message.toolCallId,
        content: message.content,
        ...(message.isError ? { is_error: true } : {}),
      };
      const last = wire.at(-1);
      if (last?.role === 'user') {
        wire[wire.length - 1] = { role: 'user', content: [...last.content, block] };
      } else {
        wire.push({ role: 'user', content: [block] });
      }
      continue;
    }

    if (message.role === 'user') {
      wire.push({ role: 'user', content: [{ type: 'text', text: message.content }] });
      continue;
    }

    const blocks: Record<string, unknown>[] = [];
    if (message.content !== '') {
      blocks.push({ type: 'text', text: message.content });
    }
    for (const call of message.toolCalls) {
      blocks.push({ type: 'tool_use', id: call.id, name: call.name, input: call.arguments });
    }
    wire.push({ role: 'assistant', content: blocks });
  }

  return { system: system.join('\n\n'), messages: wire };
}

function parseContent(content: unknown): { text: string; toolCalls: readonly ToolCall[] } {
  if (!Array.isArray(content)) {
    return { text: '', toolCalls: [] };
  }

  const texts: string[] = [];
  const toolCalls: ToolCall[] = [];

  for (const block of content.filter(isRecord)) {
    const type = readString(block, 'type');
    if (type === 'text') {
      texts.push(readString(block, 'text') ?? '');
    } else if (type === 'tool_use') {
      const name = readString(block, 'name');
      const id = readString(block, 'id');
      if (name !== undefined && id !== undefined) {
        const input = block['input'];
        toolCalls.push({ id, name, arguments: isRecord(input) ? input : {} });
      }
    }
  }

  return { text: texts.join('\n'), toolCalls };
}

function parseUsage(payload: Record<string, unknown>): TokenUsage | undefined {
  const usage = payload['usage'];
  if (!isRecord(usage)) {
    return undefined;
  }
  const input = usage['input_tokens'];
  const output = usage['output_tokens'];
  return typeof input === 'number' && typeof output === 'number'
    ? { inputTokens: input, outputTokens: output }
    : undefined;
}

/** Provider for the Anthropic Messages API. */
export class AnthropicProvider implements ModelProvider {
  readonly name = 'anthropic';
  readonly model: string;
  readonly #apiKey: string;
  readonly #baseUrl: string;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;

  constructor(options: AnthropicOptions) {
    this.model = options.model;
    this.#apiKey = options.apiKey;
    this.#baseUrl = (options.baseUrl ?? ANTHROPIC_DEFAULT_BASE_URL).replace(/\/$/, '');
    this.#timeoutMs = options.timeoutMs ?? 180_000;
    this.#fetch = options.fetchImpl ?? globalThis.fetch;
  }

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const { system, messages } = toAnthropicPayload(request.messages);

    const payload = await postJson({
      url: `${this.#baseUrl}/messages`,
      headers: {
        'x-api-key': this.#apiKey,
        'anthropic-version': ANTHROPIC_VERSION,
      },
      body: {
        model: this.model,
        max_tokens: request.maxOutputTokens ?? 8192,
        ...(system === '' ? {} : { system }),
        ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
        messages,
        ...(request.tools === undefined || request.tools.length === 0
          ? {}
          : {
              tools: request.tools.map((tool) => ({
                name: tool.name,
                description: tool.description,
                input_schema: tool.parameters,
              })),
            }),
      },
      timeoutMs: this.#timeoutMs,
      fetchImpl: this.#fetch,
      secrets: [this.#apiKey],
      provider: this.name,
    });

    if (!isRecord(payload)) {
      throw new OpenUpgradeError('MODEL_RESPONSE_INVALID', 'anthropic returned no object');
    }

    const { text, toolCalls } = parseContent(payload['content']);
    const message: AssistantMessage = { role: 'assistant', content: text, toolCalls };
    const usage = parseUsage(payload);
    return usage === undefined ? { message } : { message, usage };
  }
}
