import {
  optionalField,
  type DeclaredDependency,
  type DependencyUpdate,
  type ProjectAnalysis,
  type RegistryPackument,
  type UpgradeConfig,
} from '@openupgrade/core';
import { type NpmRegistryClient } from '../registry/npm-registry-client.js';
import {
  assessRisk,
  classifyUpdate,
  highestSatisfying,
  isResolvableRange,
  majorJumps,
  stableVersions,
} from '../versions/version-utils.js';

export interface UpdateDetectionOptions {
  /** Restricts detection to these package names. Empty means every dependency. */
  readonly include?: readonly string[];
  readonly exclude?: readonly string[];
  /** When false, major updates are excluded from the result. */
  readonly allowMajor?: boolean;
}

/** Dependencies that resolve outside the registry and cannot be compared. */
function isComparable(dependency: DeclaredDependency): boolean {
  const { range } = dependency;
  const unsupportedPrefixes = ['file:', 'link:', 'workspace:', 'git', 'github:', 'http:', 'https:'];
  return (
    !unsupportedPrefixes.some((prefix) => range.startsWith(prefix)) && isResolvableRange(range)
  );
}

/** Builds a single update record from a declared dependency and its packument. */
export function buildUpdate(
  dependency: DeclaredDependency,
  packument: RegistryPackument,
): DependencyUpdate | undefined {
  const stable = stableVersions(packument);
  const latest = packument.distTags['latest'] ?? stable[0];
  if (latest === undefined) {
    return undefined;
  }

  const currentVersion = highestSatisfying(stable, dependency.range);
  const comparisonBase = currentVersion ?? latest;
  const updateKind = classifyUpdate(comparisonBase, latest);
  if (updateKind === 'none') {
    return undefined;
  }

  const deprecated = packument.versions.find(
    (entry) => entry.version === currentVersion,
  )?.deprecated;

  const { risk, factors } = assessRisk({
    updateKind,
    majorJumps: majorJumps(comparisonBase, latest),
    isRuntimeDependency: dependency.kind === 'dependencies',
    ...optionalField('deprecated', deprecated),
  });

  return {
    name: dependency.name,
    kind: dependency.kind,
    currentRange: dependency.range,
    ...optionalField('currentVersion', currentVersion),
    targetVersion: latest,
    latestVersion: latest,
    updateKind,
    risk,
    riskFactors: factors,
    ...optionalField('deprecated', deprecated),
    ...optionalField('repositoryUrl', packument.repositoryUrl),
  };
}

/**
 * Finds every available update for an analysed project.
 *
 * Lookups that fail (unpublished or private packages, registry errors) are
 * skipped rather than aborting the run: one unreachable package must not stop
 * an upgrade of the rest.
 */
export async function detectUpdates(
  analysis: ProjectAnalysis,
  client: NpmRegistryClient,
  options: UpdateDetectionOptions = {},
): Promise<readonly DependencyUpdate[]> {
  const include = new Set(options.include ?? []);
  const exclude = new Set(options.exclude ?? []);

  const candidates = analysis.dependencies.filter(
    (dependency) =>
      isComparable(dependency) &&
      !exclude.has(dependency.name) &&
      (include.size === 0 || include.has(dependency.name)),
  );

  const results = await Promise.all(
    candidates.map(async (dependency) => {
      try {
        return buildUpdate(dependency, await client.getPackument(dependency.name));
      } catch {
        return undefined;
      }
    }),
  );

  const updates = results.filter((update): update is DependencyUpdate => update !== undefined);
  const filtered =
    options.allowMajor === false
      ? updates.filter((update) => update.updateKind !== 'major')
      : updates;

  // Highest risk first: reviewers and the agent both work top down.
  const riskOrder = { high: 0, medium: 1, low: 2 } as const;
  return filtered.sort(
    (left, right) =>
      riskOrder[left.risk] - riskOrder[right.risk] || left.name.localeCompare(right.name),
  );
}

/** Maps the upgrade configuration onto detection options. */
export function detectionOptionsFromConfig(config: UpgradeConfig): UpdateDetectionOptions {
  return {
    include: config.include,
    exclude: config.exclude,
    allowMajor: config.allowMajor,
  };
}
