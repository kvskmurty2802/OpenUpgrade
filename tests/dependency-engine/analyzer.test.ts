import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  analyzeProject,
  collectDeclaredDependencies,
  detectFrameworks,
  detectPackageManager,
  formatProjectAnalysis,
  parseManifest,
  parsePackageManagerField,
} from '@openupgrade/dependency-engine';

async function createProject(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'openupgrade-analyze-'));
  for (const [name, content] of Object.entries(files)) {
    const path = join(root, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, 'utf8');
  }
  return root;
}

const manifest = JSON.stringify({
  name: 'demo',
  version: '1.0.0',
  engines: { node: '>=20' },
  scripts: { test: 'vitest run', build: 'tsc' },
  dependencies: { express: '^4.21.0', react: '^18.3.0' },
  devDependencies: { typescript: '^5.7.0' },
});

describe('parseManifest', () => {
  it('reads the fields the analyzer needs', () => {
    const parsed = parseManifest(JSON.parse(manifest));

    expect(parsed.name).toBe('demo');
    expect(parsed.dependencies).toEqual({ express: '^4.21.0', react: '^18.3.0' });
  });

  it('drops fields with unexpected types instead of trusting them', () => {
    const parsed = parseManifest({ name: 42, dependencies: { express: 5 } });

    expect(parsed.name).toBeUndefined();
    expect(parsed.dependencies).toEqual({});
  });

  it('rejects a manifest that is not an object', () => {
    expect(() => parseManifest('nope')).toThrow(/does not contain an object/);
  });

  it('reads workspaces declared as an object', () => {
    expect(parseManifest({ workspaces: { packages: ['packages/*'] } }).workspaces).toEqual([
      'packages/*',
    ]);
  });
});

describe('collectDeclaredDependencies', () => {
  it('flattens every section, tagging the kind', () => {
    const dependencies = collectDeclaredDependencies(parseManifest(JSON.parse(manifest)));

    expect(dependencies).toContainEqual({
      name: 'express',
      range: '^4.21.0',
      kind: 'dependencies',
    });
    expect(dependencies).toContainEqual({
      name: 'typescript',
      range: '^5.7.0',
      kind: 'devDependencies',
    });
  });
});

describe('detectPackageManager', () => {
  it('prefers the lock file on disk', async () => {
    const root = await createProject({ 'package.json': manifest, 'pnpm-lock.yaml': '' });

    expect(await detectPackageManager(root, parseManifest(JSON.parse(manifest)))).toEqual({
      packageManager: 'pnpm',
      lockFile: 'pnpm-lock.yaml',
    });
  });

  it('falls back to the packageManager field', async () => {
    const root = await createProject({ 'package.json': manifest });

    expect(await detectPackageManager(root, { packageManager: 'yarn@4.1.0' })).toEqual({
      packageManager: 'yarn',
    });
  });

  it('defaults to npm', async () => {
    const root = await createProject({ 'package.json': manifest });

    expect((await detectPackageManager(root, {})).packageManager).toBe('npm');
  });

  it('parses the packageManager field', () => {
    expect(parsePackageManagerField('pnpm@9.1.0')).toBe('pnpm');
    expect(parsePackageManagerField('cargo@1.0.0')).toBeUndefined();
    expect(parsePackageManagerField(undefined)).toBeUndefined();
  });
});

describe('detectFrameworks', () => {
  it('detects frameworks from declared dependencies', () => {
    const detected = detectFrameworks([
      { name: 'next', range: '^15.0.0', kind: 'dependencies' },
      { name: 'react', range: '^18.3.0', kind: 'dependencies' },
    ]);

    expect(detected.map((framework) => framework.name)).toEqual(['Next.js', 'React']);
  });

  it('reports nothing for a project with no known framework', () => {
    expect(detectFrameworks([{ name: 'lodash', range: '^4', kind: 'dependencies' }])).toEqual([]);
  });
});

describe('analyzeProject', () => {
  it('builds the full picture of a project', async () => {
    const root = await createProject({
      'package.json': manifest,
      'package-lock.json': '{}',
      'tsconfig.json': '{}',
    });

    const analysis = await analyzeProject(root);

    expect(analysis.packageManager).toBe('npm');
    expect(analysis.lockFile).toBe('package-lock.json');
    expect(analysis.nodeVersion).toBe('>=20');
    expect(analysis.typescript).toEqual({
      enabled: true,
      configPath: 'tsconfig.json',
      range: '^5.7.0',
    });
    expect(analysis.frameworks.map((framework) => framework.id)).toEqual(['react', 'express']);
    expect(analysis.dependencies).toHaveLength(3);
    expect(analysis.isMonorepo).toBe(false);
  });

  it('reads the Node version from .nvmrc when engines is absent', async () => {
    const root = await createProject({
      'package.json': JSON.stringify({ name: 'demo' }),
      '.nvmrc': '22.11.0\n',
    });

    expect((await analyzeProject(root)).nodeVersion).toBe('22.11.0');
  });

  it('reports JavaScript when nothing indicates TypeScript', async () => {
    const root = await createProject({ 'package.json': JSON.stringify({ name: 'demo' }) });
    const analysis = await analyzeProject(root);

    expect(analysis.typescript.enabled).toBe(false);
    expect(formatProjectAnalysis(analysis)).toContain('JavaScript');
  });
});

describe('formatProjectAnalysis', () => {
  it('renders the documented report shape', async () => {
    const root = await createProject({ 'package.json': manifest, 'tsconfig.json': '{}' });
    const report = formatProjectAnalysis(await analyzeProject(root), 18);

    expect(report).toContain('Project Analysis');
    expect(report).toContain('Language:\nTypeScript');
    expect(report).toContain('Outdated:\n18');
  });
});
