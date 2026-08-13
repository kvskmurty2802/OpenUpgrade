import { ConfigurationError, type ModelConfig, type ModelProviderName } from '@openupgrade/core';
import { AnthropicProvider } from './anthropic.js';
import { GeminiProvider } from './gemini.js';
import { requireApiKey } from './http.js';
import { OpenAiCompatibleProvider } from './openai-compatible.js';
import type { ModelProvider } from './types.js';

/** Default model per provider. Every one is overridable in configuration. */
export const DEFAULT_MODELS: Readonly<Record<Exclude<ModelProviderName, 'auto'>, string>> = {
  anthropic: 'claude-sonnet-4-5',
  openai: 'gpt-4o',
  gemini: 'gemini-2.5-pro',
  ollama: 'qwen2.5-coder',
  'openai-compatible': 'gpt-4o',
};

/** Environment variable consulted for each provider's API key. */
export const DEFAULT_API_KEY_ENV: Readonly<Record<Exclude<ModelProviderName, 'auto'>, string>> = {
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
  ollama: 'OLLAMA_API_KEY',
  'openai-compatible': 'OPENAI_API_KEY',
};

const OPENAI_BASE_URL = 'https://api.openai.com/v1';
const OLLAMA_BASE_URL = 'http://localhost:11434/v1';

export interface ProviderFactoryOptions {
  readonly fetchImpl?: typeof fetch;
  /** Environment used for auto-detection. Defaults to `process.env`. */
  readonly env?: Readonly<Record<string, string | undefined>>;
}

/**
 * Picks a provider from the environment: the first vendor with credentials
 * wins, and a local Ollama endpoint is the final fallback so the tool stays
 * usable with no keys at all.
 */
export function resolveAutoProvider(
  env: Readonly<Record<string, string | undefined>>,
): Exclude<ModelProviderName, 'auto'> {
  if (env['ANTHROPIC_API_KEY'] !== undefined) {
    return 'anthropic';
  }
  if (env['OPENAI_API_KEY'] !== undefined) {
    return 'openai';
  }
  if (env['GEMINI_API_KEY'] !== undefined || env['GOOGLE_API_KEY'] !== undefined) {
    return 'gemini';
  }
  return 'ollama';
}

/** Builds the provider described by a model configuration. */
export function createProvider(
  config: ModelConfig,
  options: ProviderFactoryOptions = {},
): ModelProvider {
  const env = options.env ?? process.env;
  const resolved = config.provider === 'auto' ? resolveAutoProvider(env) : config.provider;
  const model = config.model ?? DEFAULT_MODELS[resolved];
  const apiKeyEnv = config.apiKeyEnv ?? DEFAULT_API_KEY_ENV[resolved];

  switch (resolved) {
    case 'anthropic':
      return new AnthropicProvider({
        model,
        apiKey: requireApiKey(apiKeyEnv, 'anthropic'),
        ...(config.baseUrl === undefined ? {} : { baseUrl: config.baseUrl }),
        ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
      });

    case 'gemini':
      return new GeminiProvider({
        model,
        apiKey: requireApiKey(
          env['GEMINI_API_KEY'] === undefined && env['GOOGLE_API_KEY'] !== undefined
            ? 'GOOGLE_API_KEY'
            : apiKeyEnv,
          'gemini',
        ),
        ...(config.baseUrl === undefined ? {} : { baseUrl: config.baseUrl }),
        ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
      });

    case 'openai':
      return new OpenAiCompatibleProvider({
        name: 'openai',
        model,
        baseUrl: config.baseUrl ?? OPENAI_BASE_URL,
        apiKey: requireApiKey(apiKeyEnv, 'openai'),
        ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
      });

    case 'ollama':
      return new OpenAiCompatibleProvider({
        name: 'ollama',
        model,
        // Ollama needs no credentials; a key is used only if one is configured.
        baseUrl: config.baseUrl ?? OLLAMA_BASE_URL,
        ...(env[apiKeyEnv] === undefined ? {} : { apiKey: env[apiKeyEnv] }),
        ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
      });

    case 'openai-compatible': {
      if (config.baseUrl === undefined) {
        throw new ConfigurationError(
          'model.baseUrl is required when model.provider is "openai-compatible"',
        );
      }
      return new OpenAiCompatibleProvider({
        name: 'openai-compatible',
        model,
        baseUrl: config.baseUrl,
        ...(env[apiKeyEnv] === undefined ? {} : { apiKey: env[apiKeyEnv] }),
        ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
      });
    }
  }
}
