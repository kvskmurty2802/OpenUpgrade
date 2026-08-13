/** Package managers OpenUpgrade can recognise. Only npm is driven in v1. */
export type PackageManager = 'npm' | 'yarn' | 'pnpm' | 'bun';

/** Manifest sections a dependency can be declared in. */
export type DependencyKind =
  'dependencies' | 'devDependencies' | 'peerDependencies' | 'optionalDependencies';

export const DEPENDENCY_KINDS: readonly DependencyKind[] = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];

/** A dependency exactly as declared in package.json. */
export interface DeclaredDependency {
  readonly name: string;
  /** The declared range, e.g. `^4.21.0`. */
  readonly range: string;
  readonly kind: DependencyKind;
}

/** The subset of package.json OpenUpgrade reads. Unknown fields are ignored. */
export interface PackageManifest {
  readonly name?: string;
  readonly version?: string;
  readonly private?: boolean;
  readonly packageManager?: string;
  readonly engines?: Readonly<Record<string, string>>;
  readonly scripts?: Readonly<Record<string, string>>;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
  readonly workspaces?: readonly string[];
}

/** Frameworks and runtimes recognised by the analyzer. */
export type FrameworkId =
  | 'next'
  | 'react'
  | 'vue'
  | 'angular'
  | 'svelte'
  | 'express'
  | 'fastify'
  | 'nest'
  | 'vite'
  | 'webpack'
  | 'jest'
  | 'vitest'
  | 'mocha'
  | 'eslint'
  | 'prettier';

export interface DetectedFramework {
  readonly id: FrameworkId;
  /** Human readable name, e.g. `Next.js`. */
  readonly name: string;
  /** Range declared in the manifest. */
  readonly range: string;
}

export interface TypeScriptInfo {
  /** True when the project declares TypeScript or ships a tsconfig. */
  readonly enabled: boolean;
  /** Path of the tsconfig, relative to the project root. */
  readonly configPath?: string;
  /** Declared range of the `typescript` dependency, when present. */
  readonly range?: string;
}

/** The deterministic view of a project produced by the repository analyzer. */
export interface ProjectAnalysis {
  /** Absolute path of the analysed project. */
  readonly root: string;
  readonly manifest: PackageManifest;
  readonly packageManager: PackageManager;
  /** Lock file name, relative to the root, when one exists. */
  readonly lockFile?: string;
  /** Node range from `engines.node` or `.nvmrc`. */
  readonly nodeVersion?: string;
  readonly typescript: TypeScriptInfo;
  readonly frameworks: readonly DetectedFramework[];
  readonly dependencies: readonly DeclaredDependency[];
  readonly scripts: Readonly<Record<string, string>>;
  /** True when the manifest declares workspaces. */
  readonly isMonorepo: boolean;
}
