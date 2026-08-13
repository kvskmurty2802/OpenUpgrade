export const PACKAGE_ID = '@openupgrade/dependency-engine';

export { collectDeclaredDependencies, parseManifest, readManifest } from './analyzer/manifest.js';
export {
  detectPackageManager,
  parsePackageManagerField,
  type PackageManagerDetection,
} from './analyzer/package-manager.js';
export { detectFrameworks } from './analyzer/frameworks.js';
export { detectNodeVersion, detectTypeScript } from './analyzer/environment.js';
export { analyzeProject } from './analyzer/project-analyzer.js';
export { formatProjectAnalysis } from './analyzer/report.js';

export {
  DEFAULT_REGISTRY_URL,
  NpmRegistryClient,
  normalizeRepositoryUrl,
  parsePackument,
  type RegistryClientOptions,
} from './registry/npm-registry-client.js';

export {
  assessRisk,
  classifyUpdate,
  highestSatisfying,
  isResolvableRange,
  majorJumps,
  stableVersions,
  type RiskAssessment,
} from './versions/version-utils.js';

export {
  buildUpdate,
  detectUpdates,
  detectionOptionsFromConfig,
  type UpdateDetectionOptions,
} from './updates/update-detector.js';
export { formatUpdate, formatUpdates } from './updates/report.js';

export {
  MigrationSourceCollector,
  isTagInRange,
  parseGitHubRepository,
  type SourceCollectorOptions,
} from './migration/source-collector.js';
