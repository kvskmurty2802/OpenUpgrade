import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { ConfigurationError } from './errors.js';
import { isRecord, parseJson, readString } from './json.js';
import { optionalField } from './object.js';

export type ModelProviderName =
  'auto' | 'openai' | 'anthropic' | 'gemini' | 'ollama' | 'openai-compatible';

export const MODEL_PROVIDER_NAMES: readonly ModelProviderName[] = [
  'auto',
  'openai',
  'anthropic',
  'gemini',
  'ollama',
  'openai-compatible',
];

export type ExecutionProviderName = 'docker' | 'local';

export interface ModelConfig {
  readonly provider: ModelProviderName;
  /** Model identifier passed to the provider, e.g. `claude-sonnet-4-5`. */
  readonly model?: string;
  /** Overrides the provider's default endpoint. Required for custom providers. */
  readonly baseUrl?: string;
  /**
   * Name of the environment variable holding the API key. Keys themselves are
   * never read from configuration files.
   */
  readonly apiKeyEnv?: string;
  readonly temperature: number;
  readonly maxOutputTokens: number;
}

export interface ExecutionConfig {
  readonly provider: ExecutionProviderName;
  /** Container image used by the Docker provider. */
  readonly image: string;
  /** `none` isolates the sandbox; installs need `default`. */
  readonly network: 'none' | 'default';
  readonly timeoutMs: number;
  /** Container memory limit in Docker syntax, e.g. `2g`. */
  readonly memory: string;
}

export interface UpgradeConfig {
  /** Hard cap on AI repair attempts after a failed validation. */
  readonly maxRepairAttempts: number;
  /** Hard cap on agent tool-calling iterations per repair. */
  readonly maxAgentSteps: number;
  /** When false, major updates are reported but never applied. */
  readonly allowMajor: boolean;
  /** Package names to consider. Empty means every dependency. */
  readonly include: readonly string[];
  /** Package names to skip. */
  readonly exclude: readonly string[];
}

export interface OpenUpgradeConfig {
  readonly model: ModelConfig;
  readonly execution: ExecutionConfig;
  readonly upgrade: UpgradeConfig;
}

export const DEFAULT_CONFIG: OpenUpgradeConfig = {
  model: {
    provider: 'auto',
    temperature: 0,
    maxOutputTokens: 8192,
  },
  execution: {
    provider: 'docker',
    image: 'node:22-bookworm-slim',
    network: 'default',
    timeoutMs: 600_000,
    memory: '2g',
  },
  upgrade: {
    maxRepairAttempts: 3,
    maxAgentSteps: 24,
    allowMajor: true,
    include: [],
    exclude: [],
  },
};

/** Configuration file names searched in the project root, in order. */
export const CONFIG_FILE_NAMES: readonly string[] = [
  'openupgrade.yml',
  'openupgrade.yaml',
  'openupgrade.json',
];

function requireOneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
): T | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new ConfigurationError(`"${field}" must be one of: ${allowed.join(', ')}`);
  }
  return value as T;
}

function requireNumber(
  value: unknown,
  field: string,
  min: number,
  max: number,
): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new ConfigurationError(
      `"${field}" must be a number between ${String(min)} and ${String(max)}`,
    );
  }
  return value;
}

function requireBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'boolean') {
    throw new ConfigurationError(`"${field}" must be a boolean`);
  }
  return value;
}

function requireStringArray(value: unknown, field: string): readonly string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string')) {
    throw new ConfigurationError(`"${field}" must be an array of strings`);
  }
  return value as readonly string[];
}

function requireSection(value: unknown, field: string): Record<string, unknown> {
  if (value === undefined) {
    return {};
  }
  if (!isRecord(value)) {
    throw new ConfigurationError(`"${field}" must be an object`);
  }
  return value;
}

/**
 * Validates a parsed configuration object and merges it over the defaults.
 *
 * Unknown fields are rejected loudly rather than silently ignored, so typos in
 * a configuration file never change behaviour without the user noticing.
 */
export function parseConfig(input: unknown, source = 'configuration'): OpenUpgradeConfig {
  if (input === undefined || input === null) {
    return DEFAULT_CONFIG;
  }
  if (!isRecord(input)) {
    throw new ConfigurationError(`${source} must contain an object`);
  }

  const unknownKeys = Object.keys(input).filter(
    (key) => !['model', 'execution', 'upgrade'].includes(key),
  );
  if (unknownKeys.length > 0) {
    throw new ConfigurationError(`${source} has unknown fields: ${unknownKeys.join(', ')}`);
  }

  const model = requireSection(input['model'], 'model');
  const execution = requireSection(input['execution'], 'execution');
  const upgrade = requireSection(input['upgrade'], 'upgrade');

  const modelConfig: ModelConfig = {
    provider: requireOneOf(model['provider'], MODEL_PROVIDER_NAMES, 'model.provider') ?? 'auto',
    temperature:
      requireNumber(model['temperature'], 'model.temperature', 0, 2) ??
      DEFAULT_CONFIG.model.temperature,
    maxOutputTokens:
      requireNumber(model['maxOutputTokens'], 'model.maxOutputTokens', 256, 200_000) ??
      DEFAULT_CONFIG.model.maxOutputTokens,
    // `name` matches the documented YAML shape; `model` is accepted as an alias.
    ...optionalField('model', readString(model, 'name') ?? readString(model, 'model')),
    ...optionalField('baseUrl', readString(model, 'baseUrl')),
    ...optionalField('apiKeyEnv', readString(model, 'apiKeyEnv')),
  };

  const executionConfig: ExecutionConfig = {
    provider:
      requireOneOf(execution['provider'], ['docker', 'local'] as const, 'execution.provider') ??
      DEFAULT_CONFIG.execution.provider,
    image: readString(execution, 'image') ?? DEFAULT_CONFIG.execution.image,
    network:
      requireOneOf(execution['network'], ['none', 'default'] as const, 'execution.network') ??
      DEFAULT_CONFIG.execution.network,
    timeoutMs:
      requireNumber(execution['timeoutMs'], 'execution.timeoutMs', 1_000, 3_600_000) ??
      DEFAULT_CONFIG.execution.timeoutMs,
    memory: readString(execution, 'memory') ?? DEFAULT_CONFIG.execution.memory,
  };

  const upgradeConfig: UpgradeConfig = {
    maxRepairAttempts:
      requireNumber(upgrade['maxRepairAttempts'], 'upgrade.maxRepairAttempts', 0, 3) ??
      DEFAULT_CONFIG.upgrade.maxRepairAttempts,
    maxAgentSteps:
      requireNumber(upgrade['maxAgentSteps'], 'upgrade.maxAgentSteps', 1, 100) ??
      DEFAULT_CONFIG.upgrade.maxAgentSteps,
    allowMajor: requireBoolean(upgrade['allowMajor'], 'upgrade.allowMajor') ?? true,
    include: requireStringArray(upgrade['include'], 'upgrade.include') ?? [],
    exclude: requireStringArray(upgrade['exclude'], 'upgrade.exclude') ?? [],
  };

  return { model: modelConfig, execution: executionConfig, upgrade: upgradeConfig };
}

/**
 * Loads `openupgrade.{yml,yaml,json}` from a project root, falling back to the
 * defaults when no file exists.
 */
export async function loadConfig(root: string): Promise<OpenUpgradeConfig> {
  for (const fileName of CONFIG_FILE_NAMES) {
    const path = join(root, fileName);
    let raw: string;
    try {
      raw = await readFile(path, 'utf8');
    } catch {
      continue;
    }

    const parsed: unknown = fileName.endsWith('.json') ? parseJson(raw, path) : parseYaml(raw);
    return parseConfig(parsed, path);
  }

  return DEFAULT_CONFIG;
}
