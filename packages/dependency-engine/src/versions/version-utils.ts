import semver from 'semver';
import type { RegistryPackument, RiskLevel, UpdateKind } from '@openupgrade/core';

/** Classifies the distance between two versions. */
export function classifyUpdate(from: string, to: string): UpdateKind {
  const parsedFrom = semver.parse(from) ?? semver.coerce(from);
  const parsedTo = semver.parse(to) ?? semver.coerce(to);

  if (parsedFrom === null || parsedTo === null) {
    return 'none';
  }
  if (semver.eq(parsedFrom, parsedTo)) {
    return 'none';
  }

  const diff = semver.diff(parsedFrom, parsedTo);
  switch (diff) {
    case 'major':
    case 'premajor':
      return 'major';
    case 'minor':
    case 'preminor':
      return 'minor';
    case 'patch':
    case 'prepatch':
      return 'patch';
    case 'prerelease':
      return 'prerelease';
    default:
      return 'none';
  }
}

/** Highest published version satisfying `range`, ignoring prereleases. */
export function highestSatisfying(versions: readonly string[], range: string): string | undefined {
  return semver.maxSatisfying(versions.slice(), range, { includePrerelease: false }) ?? undefined;
}

/** True when the declared range cannot be resolved against semver, e.g. `workspace:*`. */
export function isResolvableRange(range: string): boolean {
  return semver.validRange(range, { includePrerelease: true }) !== null;
}

/** Stable-only versions, newest first. */
export function stableVersions(packument: RegistryPackument): readonly string[] {
  return packument.versions
    .map((entry) => entry.version)
    .filter((version) => semver.valid(version) !== null && semver.prerelease(version) === null)
    .sort(semver.rcompare);
}

export interface RiskAssessment {
  readonly risk: RiskLevel;
  readonly factors: readonly string[];
}

/**
 * Scores how dangerous an upgrade is.
 *
 * The score is deliberately conservative and deterministic: it decides how much
 * evidence the agent gathers, and it is shown to reviewers in the pull request.
 */
export function assessRisk(input: {
  readonly updateKind: UpdateKind;
  readonly majorJumps?: number;
  readonly deprecated?: string;
  readonly isRuntimeDependency: boolean;
  readonly hasMigrationSources?: boolean;
}): RiskAssessment {
  const factors: string[] = [];
  let score = 0;

  if (input.updateKind === 'major') {
    // A major bump plus any second factor is enough to reach "high".
    score += 4;
    factors.push('Major version change');
  } else if (input.updateKind === 'minor') {
    score += 1;
    factors.push('Minor version change');
  } else if (input.updateKind === 'prerelease') {
    score += 2;
    factors.push('Prerelease version');
  }

  const jumps = input.majorJumps ?? 0;
  if (jumps > 1) {
    score += 2;
    factors.push(`Skips ${String(jumps)} major versions`);
  }

  if (input.deprecated !== undefined) {
    score += 2;
    factors.push('Current version is deprecated');
  }

  if (input.isRuntimeDependency) {
    score += 1;
    factors.push('Runtime dependency');
  }

  if (input.hasMigrationSources === false && input.updateKind === 'major') {
    score += 1;
    factors.push('No migration documentation found');
  }

  const risk: RiskLevel = score >= 5 ? 'high' : score >= 2 ? 'medium' : 'low';
  return { risk, factors };
}

/** Number of major versions between two versions, e.g. 4.x to 6.x is 2. */
export function majorJumps(from: string, to: string): number {
  const parsedFrom = semver.parse(from);
  const parsedTo = semver.parse(to);
  if (parsedFrom === null || parsedTo === null) {
    return 0;
  }
  return Math.max(0, parsedTo.major - parsedFrom.major);
}
