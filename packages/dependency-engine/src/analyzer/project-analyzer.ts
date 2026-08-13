import { resolve } from 'node:path';
import { optionalField, type ProjectAnalysis } from '@openupgrade/core';
import { detectNodeVersion, detectTypeScript } from './environment.js';
import { detectFrameworks } from './frameworks.js';
import { collectDeclaredDependencies, readManifest } from './manifest.js';
import { detectPackageManager } from './package-manager.js';

/**
 * Builds the deterministic picture of a project that every later phase reads.
 *
 * The analysis touches only the repository: nothing is installed, executed or
 * fetched, so it is safe to run against untrusted code.
 */
export async function analyzeProject(root: string): Promise<ProjectAnalysis> {
  const absoluteRoot = resolve(root);
  const manifest = await readManifest(absoluteRoot);
  const dependencies = collectDeclaredDependencies(manifest);

  const [packageManagerDetection, nodeVersion, typescript] = await Promise.all([
    detectPackageManager(absoluteRoot, manifest),
    detectNodeVersion(absoluteRoot, manifest),
    detectTypeScript(absoluteRoot, dependencies),
  ]);

  return {
    root: absoluteRoot,
    manifest,
    packageManager: packageManagerDetection.packageManager,
    ...optionalField('lockFile', packageManagerDetection.lockFile),
    ...optionalField('nodeVersion', nodeVersion),
    typescript,
    frameworks: detectFrameworks(dependencies),
    dependencies,
    scripts: manifest.scripts ?? {},
    isMonorepo: (manifest.workspaces?.length ?? 0) > 0,
  };
}
