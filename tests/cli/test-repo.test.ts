import { describe, expect, it } from 'vitest';
import { analyzeProject, formatProjectAnalysis } from '@openupgrade/dependency-engine';

/**
 * Guards the sample project used to exercise `openupgrade analyze`.
 *
 * The assertions are offline: they check what the analyzer reads from the
 * repository, never what the npm registry currently publishes.
 */
describe('test-repo fixture', () => {
  it('is detected as a TypeScript Express project', async () => {
    const analysis = await analyzeProject('test-repo');

    expect(analysis.typescript.enabled).toBe(true);
    expect(analysis.typescript.configPath).toBe('tsconfig.json');
    expect(analysis.frameworks.map((framework) => framework.id)).toContain('express');
    expect(analysis.packageManager).toBe('npm');
    expect(analysis.lockFile).toBe('package-lock.json');
    expect(analysis.nodeVersion).toBe('>=20');
  });

  it('declares dependencies that are behind on purpose', async () => {
    const analysis = await analyzeProject('test-repo');
    const ranges = new Map(
      analysis.dependencies.map((dependency) => [dependency.name, dependency.range]),
    );

    // If someone "helpfully" upgrades these, the fixture stops being useful.
    expect(ranges.get('express')).toBe('^4.17.1');
    expect(ranges.get('typescript')).toBe('^4.9.5');
    expect(analysis.dependencies.length).toBeGreaterThanOrEqual(8);
  });

  it('renders a report even with no registry lookup', async () => {
    const report = formatProjectAnalysis(await analyzeProject('test-repo'));

    expect(report).toContain('Framework:\nExpress');
    expect(report).toContain('Language:\nTypeScript');
  });
});
