import { OpenUpgradeError, firstOfArray, isRecord, readString } from '@openupgrade/core';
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

export const GEMINI_DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

export interface GeminiOptions {
  readonly model: string;
  readonly apiKey: string;
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

interface GeminiContent {
  readonly role: 'user' | 'model';
  readonly parts: readonly Record<string, unknown>[];
}

/** Converts neutral messages into Gemini `contents`, hoisting system text out. */
export function toGeminiPayload(messages: readonly ChatMessage[]): {
  readonly systemInstruction: string;
  readonly contents: readonly GeminiContent[];
} {
  const system: string[] = [];
  const contents: GeminiContent[] = [];

  for (const message of messages) {
    switch (message.role) {
      case 'system':
        system.push(message.content);
        break;
      case 'user':
        contents.push({ role: 'user', parts: [{ text: message.content }] });
        break;
      case 'tool':
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: message.name,
                response: { content: message.content, error: message.isError },
              },
            },
          ],
        });
        break;
      case 'assistant': {
        const parts: Record<string, unknown>[] = [];
        if (message.content !== '') {
          parts.push({ text: message.content });
        }
        for (const call of message.toolCalls) {
          parts.push({ functionCall: { name: call.name, args: call.arguments } });
        }
        contents.push({ role: 'model', parts });
        break;
      }
    }
  }

  return { systemInstruction: system.join('\n\n'), contents };
}

function parseParts(parts: unknown): { text: string; toolCalls: readonly ToolCall[] } {
  if (!Array.isArray(parts)) {
    return { text: '', toolCalls: [] };
  }

  const texts: string[] = [];
  const toolCalls: ToolCall[] = [];

  for (const [index, part] of parts.filter(isRecord).entries()) {
    const text = readString(part, 'text');
    if (text !== undefined) {
      texts.push(text);
    }

    const call = part['functionCall'];
    if (isRecord(call)) {
      const name = readString(call, 'name');
      if (name !== undefined) {
        const args = call['args'];
        // Gemini does not return call identifiers; derive a stable one.
        toolCalls.push({
          id: `${name}-${String(index)}`,
          name,
          arguments: isRecord(args) ? args : {},
        });
      }
    }
  }

  return { text: texts.join('\n'), toolCalls };
}

function parseUsage(payload: Record<string, unknown>): TokenUsage | undefined {
  const usage = payload['usageMetadata'];
  if (!isRecord(usage)) {
    return undefined;
  }
  const input = usage['promptTokenCount'];
  const output = usage['candidatesTokenCount'];
  return typeof input === 'number' && typeof output === 'number'
    ? { inputTokens: input, outputTokens: output }
    : undefined;
}

/** Provider for the Google Gemini generateContent API. */
export class GeminiProvider implements ModelProvider {
  readonly name = 'gemini';
  readonly model: string;
  readonly #apiKey: string;
  readonly #baseUrl: string;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;

  constructor(options: GeminiOptions) {
    this.model = options.model;
    this.#apiKey = options.apiKey;
    this.#baseUrl = (options.baseUrl ?? GEMINI_DEFAULT_BASE_URL).replace(/\/$/, '');
    this.#timeoutMs = options.timeoutMs ?? 180_000;
    this.#fetch = options.fetchImpl ?? globalThis.fetch;
  }

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const { systemInstruction, contents } = toGeminiPayload(request.messages);

    const payload = await postJson({
      url: `${this.#baseUrl}/models/${this.model}:generateContent`,
      // The key travels in a header rather than the query string so it cannot
      // end up in proxy access logs.
      headers: { 'x-goog-api-key': this.#apiKey },
      body: {
        contents,
        ...(systemInstruction === ''
          ? {}
          : { systemInstruction: { parts: [{ text: systemInstruction }] } }),
        generationConfig: {
          ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
          ...(request.maxOutputTokens === undefined
            ? {}
            : { maxOutputTokens: request.maxOutputTokens }),
        },
        ...(request.tools === undefined || request.tools.length === 0
          ? {}
          : {
              tools: [
                {
                  functionDeclarations: request.tools.map((tool) => ({
                    name: tool.name,
                    description: tool.description,
                    parameters: tool.parameters,
                  })),
                },
              ],
            }),
      },
      timeoutMs: this.#timeoutMs,
      fetchImpl: this.#fetch,
      secrets: [this.#apiKey],
      provider: this.name,
    });

    if (!isRecord(payload)) {
      throw new OpenUpgradeError('MODEL_RESPONSE_INVALID', 'gemini returned no object');
    }

    const candidates = payload['candidates'];
    const first = firstOfArray(candidates);
    const content = isRecord(first) ? first['content'] : undefined;
    const { text, toolCalls } = parseParts(isRecord(content) ? content['parts'] : undefined);

    const message: AssistantMessage = { role: 'assistant', content: text, toolCalls };
    const usage = parseUsage(payload);
    return usage === undefined ? { message } : { message, usage };
  }
}
