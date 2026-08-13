import { describe, expect, it, vi } from 'vitest';
import type { ChatMessage } from '@openupgrade/ai-engine';
import {
  AnthropicProvider,
  DEFAULT_MODELS,
  GeminiProvider,
  OpenAiCompatibleProvider,
  createProvider,
  extractJsonObject,
  resolveAutoProvider,
  toAnthropicPayload,
  toGeminiPayload,
} from '@openupgrade/ai-engine';

const conversation: readonly ChatMessage[] = [
  { role: 'system', content: 'be careful' },
  { role: 'user', content: 'upgrade express' },
  {
    role: 'assistant',
    content: 'reading',
    toolCalls: [{ id: 'call-1', name: 'read_file', arguments: { path: 'a.ts' } }],
  },
  { role: 'tool', toolCallId: 'call-1', name: 'read_file', content: 'contents', isError: false },
];

function jsonResponse(body: unknown): typeof fetch {
  return vi.fn(async () => Promise.resolve(new Response(JSON.stringify(body))));
}

describe('toAnthropicPayload', () => {
  it('hoists system messages and maps tool blocks', () => {
    const { system, messages } = toAnthropicPayload(conversation);

    expect(system).toBe('be careful');
    expect(messages).toHaveLength(3);
    expect(messages[1]?.content[0]).toMatchObject({ type: 'text', text: 'reading' });
    expect(messages[1]?.content[1]).toMatchObject({ type: 'tool_use', id: 'call-1' });
    expect(messages[2]?.content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'call-1' });
  });

  it('merges consecutive tool results into one user turn', () => {
    const { messages } = toAnthropicPayload([
      ...conversation,
      { role: 'tool', toolCallId: 'call-2', name: 'read_file', content: 'more', isError: true },
    ]);

    expect(messages.at(-1)?.content).toHaveLength(2);
  });
});

describe('toGeminiPayload', () => {
  it('maps assistant tool calls and tool results', () => {
    const { systemInstruction, contents } = toGeminiPayload(conversation);

    expect(systemInstruction).toBe('be careful');
    expect(contents[1]?.parts[1]).toMatchObject({ functionCall: { name: 'read_file' } });
    expect(contents[2]?.parts[0]).toMatchObject({ functionResponse: { name: 'read_file' } });
  });
});

describe('OpenAiCompatibleProvider', () => {
  it('parses a tool call from the response', async () => {
    const provider = new OpenAiCompatibleProvider({
      name: 'openai',
      model: 'gpt-4o',
      baseUrl: 'https://example.test/v1',
      apiKey: 'sk-test-key-value-1234',
      fetchImpl: jsonResponse({
        choices: [
          {
            message: {
              content: null,
              tool_calls: [
                {
                  id: 'call-9',
                  function: { name: 'read_file', arguments: '{"path":"a.ts"}' },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 4 },
      }),
    });

    const response = await provider.complete({ messages: conversation });

    expect(response.message.toolCalls).toEqual([
      { id: 'call-9', name: 'read_file', arguments: { path: 'a.ts' } },
    ]);
    expect(response.usage).toEqual({ inputTokens: 10, outputTokens: 4 });
  });

  it('reports a failed request without leaking the key', async () => {
    const provider = new OpenAiCompatibleProvider({
      name: 'openai',
      model: 'gpt-4o',
      baseUrl: 'https://example.test/v1',
      apiKey: 'sk-test-key-value-1234',
      fetchImpl: vi.fn(async () =>
        Promise.resolve(new Response('bad key sk-test-key-value-1234', { status: 401 })),
      ),
    });

    await expect(provider.complete({ messages: conversation })).rejects.toThrow(/\[redacted\]/);
  });
});

describe('AnthropicProvider', () => {
  it('parses text and tool use blocks', async () => {
    const provider = new AnthropicProvider({
      model: 'claude-sonnet-4-5',
      apiKey: 'sk-ant-test-key-1234567',
      fetchImpl: jsonResponse({
        content: [
          { type: 'text', text: 'working' },
          { type: 'tool_use', id: 'call-3', name: 'search_code', input: { pattern: 'a' } },
        ],
        usage: { input_tokens: 5, output_tokens: 2 },
      }),
    });

    const response = await provider.complete({ messages: conversation });

    expect(response.message.content).toBe('working');
    expect(response.message.toolCalls[0]?.name).toBe('search_code');
  });
});

describe('GeminiProvider', () => {
  it('parses candidate parts', async () => {
    const provider = new GeminiProvider({
      model: 'gemini-2.5-pro',
      apiKey: 'AIzaTestKeyValue1234567',
      fetchImpl: jsonResponse({
        candidates: [{ content: { parts: [{ text: 'done' }] } }],
        usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 3 },
      }),
    });

    const response = await provider.complete({ messages: conversation });

    expect(response.message.content).toBe('done');
    expect(response.usage?.inputTokens).toBe(7);
  });
});

describe('createProvider', () => {
  it('selects a vendor from the environment', () => {
    expect(resolveAutoProvider({ ANTHROPIC_API_KEY: 'x' })).toBe('anthropic');
    expect(resolveAutoProvider({ OPENAI_API_KEY: 'x' })).toBe('openai');
    expect(resolveAutoProvider({ GOOGLE_API_KEY: 'x' })).toBe('gemini');
  });

  it('falls back to a local Ollama endpoint with no credentials', () => {
    const provider = createProvider(
      { provider: 'auto', temperature: 0, maxOutputTokens: 1024 },
      { env: {} },
    );

    expect(provider.name).toBe('ollama');
    expect(provider.model).toBe(DEFAULT_MODELS.ollama);
  });

  it('requires a base URL for a custom OpenAI-compatible endpoint', () => {
    expect(() =>
      createProvider(
        { provider: 'openai-compatible', temperature: 0, maxOutputTokens: 1024 },
        { env: {} },
      ),
    ).toThrow(/baseUrl is required/);
  });

  it('reports a missing API key clearly', () => {
    expect(() =>
      createProvider({ provider: 'anthropic', temperature: 0, maxOutputTokens: 1024 }, { env: {} }),
    ).toThrow(/ANTHROPIC_API_KEY/);
  });
});

describe('extractJsonObject', () => {
  it('reads JSON out of a fenced block', () => {
    expect(extractJsonObject('Sure:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it('reads a bare object surrounded by prose', () => {
    expect(extractJsonObject('here it is {"a":2} thanks')).toEqual({ a: 2 });
  });

  it('fails clearly when there is no object', () => {
    expect(() => extractJsonObject('no json here')).toThrow(/no JSON object/);
  });
});
