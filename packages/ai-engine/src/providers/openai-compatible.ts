import { OpenUpgradeError, firstOfArray, isRecord, parseJson, readString } from '@openupgrade/core';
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

export interface OpenAiCompatibleOptions {
  readonly name: string;
  readonly model: string;
  readonly baseUrl: string;
  /** Omitted for local endpoints such as Ollama. */
  readonly apiKey?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

function toWireMessage(message: ChatMessage): Record<string, unknown> {
  switch (message.role) {
    case 'assistant':
      return {
        role: 'assistant',
        content: message.content === '' ? null : message.content,
        ...(message.toolCalls.length === 0
          ? {}
          : {
              tool_calls: message.toolCalls.map((call) => ({
                id: call.id,
                type: 'function',
                function: { name: call.name, arguments: JSON.stringify(call.arguments) },
              })),
            }),
      };
    case 'tool':
      return { role: 'tool', tool_call_id: message.toolCallId, content: message.content };
    default:
      return { role: message.role, content: message.content };
  }
}

function parseToolCalls(rawCalls: unknown): readonly ToolCall[] {
  if (!Array.isArray(rawCalls)) {
    return [];
  }

  return rawCalls.filter(isRecord).flatMap((call) => {
    const fn = call['function'];
    if (!isRecord(fn)) {
      return [];
    }
    const name = readString(fn, 'name');
    if (name === undefined) {
      return [];
    }
    const rawArguments = readString(fn, 'arguments') ?? '{}';
    const parsed: unknown = parseJson(
      rawArguments === '' ? '{}' : rawArguments,
      `${name} arguments`,
    );
    return [
      {
        id: readString(call, 'id') ?? name,
        name,
        arguments: isRecord(parsed) ? parsed : {},
      },
    ];
  });
}

function parseUsage(payload: Record<string, unknown>): TokenUsage | undefined {
  const usage = payload['usage'];
  if (!isRecord(usage)) {
    return undefined;
  }
  const input = usage['prompt_tokens'];
  const output = usage['completion_tokens'];
  return typeof input === 'number' && typeof output === 'number'
    ? { inputTokens: input, outputTokens: output }
    : undefined;
}

/**
 * Provider for every endpoint that speaks the OpenAI chat completions API:
 * OpenAI itself, OpenRouter, Ollama and self-hosted gateways.
 */
export class OpenAiCompatibleProvider implements ModelProvider {
  readonly name: string;
  readonly model: string;
  readonly #baseUrl: string;
  readonly #apiKey: string | undefined;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;

  constructor(options: OpenAiCompatibleOptions) {
    this.name = options.name;
    this.model = options.model;
    this.#baseUrl = options.baseUrl.replace(/\/$/, '');
    this.#apiKey = options.apiKey;
    this.#timeoutMs = options.timeoutMs ?? 180_000;
    this.#fetch = options.fetchImpl ?? globalThis.fetch;
  }

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const payload = await postJson({
      url: `${this.#baseUrl}/chat/completions`,
      headers: this.#apiKey === undefined ? {} : { authorization: `Bearer ${this.#apiKey}` },
      body: {
        model: this.model,
        messages: request.messages.map(toWireMessage),
        ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
        ...(request.maxOutputTokens === undefined
          ? {}
          : { max_completion_tokens: request.maxOutputTokens }),
        ...(request.tools === undefined || request.tools.length === 0
          ? {}
          : {
              tools: request.tools.map((tool) => ({
                type: 'function',
                function: {
                  name: tool.name,
                  description: tool.description,
                  parameters: tool.parameters,
                },
              })),
            }),
      },
      timeoutMs: this.#timeoutMs,
      fetchImpl: this.#fetch,
      secrets: this.#apiKey === undefined ? [] : [this.#apiKey],
      provider: this.name,
    });

    if (!isRecord(payload)) {
      throw new OpenUpgradeError('MODEL_RESPONSE_INVALID', `${this.name} returned no object`);
    }

    const choices = payload['choices'];
    const first = firstOfArray(choices);
    const rawMessage = isRecord(first) ? first['message'] : undefined;
    if (!isRecord(rawMessage)) {
      throw new OpenUpgradeError('MODEL_RESPONSE_INVALID', `${this.name} returned no message`);
    }

    const message: AssistantMessage = {
      role: 'assistant',
      content: readString(rawMessage, 'content') ?? '',
      toolCalls: parseToolCalls(rawMessage['tool_calls']),
    };

    const usage = parseUsage(payload);
    return usage === undefined ? { message } : { message, usage };
  }
}
