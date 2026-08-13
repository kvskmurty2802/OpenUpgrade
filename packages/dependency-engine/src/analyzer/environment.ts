import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  optionalField,
  type DeclaredDependency,
  type PackageManifest,
  type TypeScriptInfo,
} from '@openupgrade/core';

/** tsconfig names checked in the project root, in priority order. */
const TSCONFIG_FILES: readonly string[] = ['tsconfig.json', 'tsconfig.base.json'];

async function readIfPresent(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return undefined;
  }
}

/**
 * Resolves the Node version the project targets, preferring the explicit
 * `engines.node` range over the looser `.nvmrc` hint.
 */
export async function detectNodeVersion(
  root: string,
  manifest: PackageManifest,
): Promise<string | undefined> {
  const declared = manifest.engines?.['node'];
  if (declared !== undefined && declared.trim() !== '') {
    return declared.trim();
  }

  const nvmrc = await readIfPresent(join(root, '.nvmrc'));
  const firstLine = nvmrc?.split('\n')[0]?.trim();
  return firstLine === undefined || firstLine === '' ? undefined : firstLine;
}

/** Detects TypeScript from a tsconfig on disk or a declared `typescript` dependency. */
export async function detectTypeScript(
  root: string,
  dependencies: readonly DeclaredDependency[],
): Promise<TypeScriptInfo> {
  const declared = dependencies.find((dependency) => dependency.name === 'typescript');

  let configPath: string | undefined;
  for (const candidate of TSCONFIG_FILES) {
    if ((await readIfPresent(join(root, candidate))) !== undefined) {
      configPath = candidate;
      break;
    }
  }

  return {
    enabled: configPath !== undefined || declared !== undefined,
    ...optionalField('configPath', configPath),
    ...optionalField('range', declared?.range),
  };
}
