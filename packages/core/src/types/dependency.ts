import type { DependencyKind } from './project.js';

/** Semantic classification of the distance between two versions. */
export type UpdateKind = 'major' | 'minor' | 'patch' | 'prerelease' | 'none';

/** How much care an upgrade demands. Drives agent behaviour and PR labelling. */
export type RiskLevel = 'low' | 'medium' | 'high';

/** A single available dependency update. */
export interface DependencyUpdate {
  readonly name: string;
  readonly kind: DependencyKind;
  /** Range declared in package.json, e.g. `^4.21.0`. */
  readonly currentRange: string;
  /** Highest published version satisfying the declared range, when resolvable. */
  readonly currentVersion?: string;
  /** Version this update targets. */
  readonly targetVersion: string;
  /** Latest version on the `latest` dist-tag. */
  readonly latestVersion: string;
  readonly updateKind: UpdateKind;
  readonly risk: RiskLevel;
  /** Deprecation notice published for the current version, when any. */
  readonly deprecated?: string;
  /** Normalised https repository URL, used to collect migration sources. */
  readonly repositoryUrl?: string;
  /** Reasons contributing to the risk level, for transparency in the PR. */
  readonly riskFactors: readonly string[];
}

/** Registry metadata for one published version. */
export interface RegistryVersion {
  readonly version: string;
  readonly deprecated?: string;
  readonly engines?: Readonly<Record<string, string>>;
}

/** The subset of an npm packument OpenUpgrade uses. */
export interface RegistryPackument {
  readonly name: string;
  readonly distTags: Readonly<Record<string, string>>;
  readonly versions: readonly RegistryVersion[];
  readonly repositoryUrl?: string;
  readonly homepage?: string;
  /** Publish timestamps keyed by version, when the registry provides them. */
  readonly time?: Readonly<Record<string, string>>;
}
