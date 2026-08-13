export const PACKAGE_ID = '@openupgrade/ai-engine';

export type {
  AssistantMessage,
  ChatMessage,
  CompletionRequest,
  CompletionResponse,
  JsonSchema,
  JsonSchemaProperty,
  ModelProvider,
  SystemMessage,
  TokenUsage,
  ToolCall,
  ToolDefinition,
  ToolResultMessage,
  UserMessage,
} from './providers/types.js';

export { AnthropicProvider, toAnthropicPayload } from './providers/anthropic.js';
export { GeminiProvider, toGeminiPayload } from './providers/gemini.js';
export { OpenAiCompatibleProvider } from './providers/openai-compatible.js';
export {
  DEFAULT_API_KEY_ENV,
  DEFAULT_MODELS,
  createProvider,
  resolveAutoProvider,
  type ProviderFactoryOptions,
} from './providers/factory.js';

export {
  ToolRegistry,
  optionalStringArg,
  requireStringArg,
  stringArrayArg,
  type AgentTool,
  type ToolExecution,
} from './tools/tool.js';
export { FileChangeRecorder } from './tools/change-recorder.js';
export { createFileTools, type FileToolsOptions } from './tools/filesystem-tools.js';
export {
  createCommandTools,
  formatCommandResult,
  type CommandToolsOptions,
} from './tools/command-tools.js';
export {
  ALLOWED_COMMANDS,
  DENIED_NPM_SUBCOMMANDS,
  assertCommandAllowed,
} from './tools/command-policy.js';
export { IGNORED_DIRECTORIES, SOURCE_EXTENSIONS, walkSourceFiles } from './tools/walk.js';

export { Agent, type AgentOptions, type AgentRunResult } from './agent/agent.js';
export {
  MIGRATION_SYSTEM_PROMPT,
  buildMigrationPrompt,
  buildRepairPrompt,
} from './agent/prompts.js';
export {
  runCodeMigration,
  runRepair,
  type MigrationAgentOptions,
} from './agent/migration-agent.js';

export { analyzeMigration, type MigrationAnalysisOptions } from './migration/migration-analyzer.js';
export { extractJsonObject } from './migration/json-response.js';
export { formatMigrationKnowledge } from './migration/report.js';
