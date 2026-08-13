/** Where a piece of migration evidence came from. */
export type MigrationSourceKind = 'release-notes' | 'changelog' | 'migration-guide';

/** Raw, unsummarised evidence about an upgrade. Collected deterministically. */
export interface MigrationSource {
  readonly kind: MigrationSourceKind;
  readonly url?: string;
  /** Plain text or markdown extracted from the source. */
  readonly content: string;
}

/** One breaking change the agent must account for. */
export interface BreakingChange {
  readonly title: string;
  readonly description: string;
  /** Symbols, imports or APIs the change touches, used to target a code search. */
  readonly affectedApis: readonly string[];
  /** Concrete migration instruction, when the source provides one. */
  readonly remediation?: string;
}

/** The distilled understanding of an upgrade, produced in Phase 3. */
export interface MigrationKnowledge {
  readonly packageName: string;
  readonly fromVersion: string;
  readonly toVersion: string;
  readonly summary: string;
  readonly breakingChanges: readonly BreakingChange[];
  readonly sources: readonly MigrationSource[];
  /** True when no source could be collected and the summary is a fallback. */
  readonly incomplete: boolean;
}
