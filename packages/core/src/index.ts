export const PACKAGE_ID = '@openupgrade/core';

export { OpenUpgradeError, ConfigurationError, isOpenUpgradeError } from './errors.js';
export {
  createLogger,
  isLevelEnabled,
  type Logger,
  type LoggerOptions,
  type LogLevel,
  type LogSink,
  type WritableLogLevel,
} from './logger.js';

export {
  CONFIG_FILE_NAMES,
  DEFAULT_CONFIG,
  MODEL_PROVIDER_NAMES,
  loadConfig,
  parseConfig,
  type ExecutionConfig,
  type ExecutionProviderName,
  type ModelConfig,
  type ModelProviderName,
  type OpenUpgradeConfig,
  type UpgradeConfig,
} from './config.js';

export {
  firstOfArray,
  isRecord,
  parseJson,
  readJsonFile,
  readString,
  readStringMap,
} from './json.js';
export { spawnCommand, type SpawnOptions } from './process.js';
export { optionalField } from './object.js';
export { redactSecrets } from './redact.js';
export { isPathInside, relativeToRoot, resolveWithinRoot, toPosixPath } from './paths.js';

export {
  DEPENDENCY_KINDS,
  type DeclaredDependency,
  type DependencyKind,
  type DetectedFramework,
  type FrameworkId,
  type PackageManager,
  type PackageManifest,
  type ProjectAnalysis,
  type TypeScriptInfo,
} from './types/project.js';

export type {
  DependencyUpdate,
  RegistryPackument,
  RegistryVersion,
  RiskLevel,
  UpdateKind,
} from './types/dependency.js';

export type {
  BreakingChange,
  MigrationKnowledge,
  MigrationSource,
  MigrationSourceKind,
} from './types/migration.js';

export {
  isCommandSuccessful,
  type CommandRequest,
  type CommandResult,
  type ExecutionProvider,
} from './types/execution.js';

export {
  VALIDATION_STEP_ORDER,
  failedSteps,
  type ValidationReport,
  type ValidationStepName,
  type ValidationStepResult,
} from './types/validation.js';

export type { FileChange, ModelUsage, UpgradeOutcome, UpgradeResult } from './types/upgrade.js';
