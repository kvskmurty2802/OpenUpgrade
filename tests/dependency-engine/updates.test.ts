import { describe, expect, it, vi } from 'vitest';
import type { DeclaredDependency, ProjectAnalysis, RegistryPackument } from '@openupgrade/core';
import {
  NpmRegistryClient,
  assessRisk,
  buildUpdate,
  classifyUpdate,
  detectUpdates,
  formatUpdate,
  highestSatisfying,
  isTagInRange,
  majorJumps,
  normalizeRepositoryUrl,
  parseGitHubRepository,
  parsePackument,
  stableVersions,
} from '@openupgrade/dependency-engine';

const packument: RegistryPackument = {
  name: 'express',
  distTags: { latest: '5.1.0' },
  versions: [
    { version: '4.21.0' },
    { version: '4.21.2', deprecated: 'no longer maintained' },
    { version: '5.0.0-beta.1' },
    { version: '5.1.0' },
  ],
  repositoryUrl: 'https://github.com/expressjs/express',
};

const express: DeclaredDependency = {
  name: 'express',
  range: '^4.21.0',
  kind: 'dependencies',
};

describe('classifyUpdate', () => {
  it.each([
    ['4.21.0', '5.1.0', 'major'],
    ['4.21.0', '4.22.0', 'minor'],
    ['4.21.0', '4.21.1', 'patch'],
    ['4.21.0', '4.21.0', 'none'],
  ])('classifies %s to %s as %s', (from, to, expected) => {
    expect(classifyUpdate(from, to)).toBe(expected);
  });

  it('returns none for unparseable versions', () => {
    expect(classifyUpdate('workspace:*', '1.0.0')).toBe('none');
  });
});

describe('version helpers', () => {
  it('finds the highest version satisfying a range', () => {
    expect(highestSatisfying(['4.21.0', '4.21.2', '5.1.0'], '^4.21.0')).toBe('4.21.2');
  });

  it('excludes prereleases from the stable list', () => {
    expect(stableVersions(packument)).toEqual(['5.1.0', '4.21.2', '4.21.0']);
  });

  it('counts major jumps', () => {
    expect(majorJumps('4.21.0', '6.0.0')).toBe(2);
    expect(majorJumps('4.21.0', '4.22.0')).toBe(0);
  });
});

describe('assessRisk', () => {
  it('rates a major runtime upgrade as high', () => {
    const { risk, factors } = assessRisk({ updateKind: 'major', isRuntimeDependency: true });

    expect(risk).toBe('high');
    expect(factors).toContain('Major version change');
  });

  it('rates a patch on a dev dependency as low', () => {
    expect(assessRisk({ updateKind: 'patch', isRuntimeDependency: false }).risk).toBe('low');
  });

  it('raises risk when the current version is deprecated', () => {
    expect(
      assessRisk({ updateKind: 'minor', isRuntimeDependency: false, deprecated: 'gone' }).risk,
    ).toBe('medium');
  });
});

describe('buildUpdate', () => {
  it('describes an available major upgrade', () => {
    const update = buildUpdate(express, packument);

    expect(update).toMatchObject({
      name: 'express',
      currentVersion: '4.21.2',
      targetVersion: '5.1.0',
      updateKind: 'major',
      risk: 'high',
      deprecated: 'no longer maintained',
      repositoryUrl: 'https://github.com/expressjs/express',
    });
  });

  it('returns nothing when the dependency is already current', () => {
    expect(buildUpdate({ ...express, range: '^5.1.0' }, packument)).toBeUndefined();
  });
});

describe('detectUpdates', () => {
  const analysis = {
    root: '/project',
    manifest: {},
    packageManager: 'npm',
    typescript: { enabled: false },
    frameworks: [],
    dependencies: [
      express,
      { name: 'local-lib', range: 'file:../lib', kind: 'dependencies' },
      { name: 'private-pkg', range: '^1.0.0', kind: 'dependencies' },
    ],
    scripts: {},
    isMonorepo: false,
  } satisfies ProjectAnalysis;

  function createClient(): NpmRegistryClient {
    const client = new NpmRegistryClient();
    vi.spyOn(client, 'getPackument').mockImplementation(async (name) => {
      if (name === 'express') {
        return Promise.resolve(packument);
      }
      return Promise.reject(new Error('not found'));
    });
    return client;
  }

  it('skips dependencies that cannot be compared and lookups that fail', async () => {
    const updates = await detectUpdates(analysis, createClient());

    expect(updates.map((update) => update.name)).toEqual(['express']);
  });

  it('honours the allowMajor setting', async () => {
    expect(await detectUpdates(analysis, createClient(), { allowMajor: false })).toEqual([]);
  });

  it('honours include and exclude lists', async () => {
    expect(await detectUpdates(analysis, createClient(), { exclude: ['express'] })).toEqual([]);
    expect(await detectUpdates(analysis, createClient(), { include: ['nothing-here'] })).toEqual(
      [],
    );
  });
});

describe('registry parsing', () => {
  it('normalises repository URLs', () => {
    expect(normalizeRepositoryUrl('git+https://github.com/expressjs/express.git')).toBe(
      'https://github.com/expressjs/express',
    );
    expect(normalizeRepositoryUrl('git@github.com:expressjs/express.git')).toBe(
      'https://github.com/expressjs/express',
    );
    expect(normalizeRepositoryUrl('expressjs/express')).toBe(
      'https://github.com/expressjs/express',
    );
    expect(normalizeRepositoryUrl(undefined)).toBeUndefined();
  });

  it('parses a packument document', () => {
    const parsed = parsePackument(
      {
        name: 'express',
        'dist-tags': { latest: '5.1.0' },
        versions: { '5.1.0': { version: '5.1.0' } },
        repository: { url: 'git+https://github.com/expressjs/express.git' },
      },
      'express',
    );

    expect(parsed.distTags['latest']).toBe('5.1.0');
    expect(parsed.versions).toEqual([{ version: '5.1.0' }]);
    expect(parsed.repositoryUrl).toBe('https://github.com/expressjs/express');
  });

  it('fetches and caches a packument', async () => {
    const fetchImpl = vi.fn(async () =>
      Promise.resolve(
        new Response(JSON.stringify({ name: 'express', 'dist-tags': { latest: '5.1.0' } })),
      ),
    );
    const client = new NpmRegistryClient({ fetchImpl: fetchImpl as unknown as typeof fetch });

    await client.getPackument('express');
    await client.getPackument('express');

    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('reports a missing package clearly', async () => {
    const fetchImpl = vi.fn(async () => Promise.resolve(new Response('', { status: 404 })));
    const client = new NpmRegistryClient({ fetchImpl: fetchImpl as unknown as typeof fetch });

    await expect(client.getPackument('nope')).rejects.toThrow(/not published/);
  });
});

describe('migration sources', () => {
  it('extracts owner and repo from a GitHub URL', () => {
    expect(parseGitHubRepository('https://github.com/expressjs/express')).toEqual({
      owner: 'expressjs',
      repo: 'express',
    });
    expect(parseGitHubRepository('https://gitlab.com/a/b')).toBeUndefined();
  });

  it('selects release tags inside the upgrade range', () => {
    expect(isTagInRange('v5.0.0', '4.21.0', '5.1.0')).toBe(true);
    expect(isTagInRange('v4.20.0', '4.21.0', '5.1.0')).toBe(false);
    expect(isTagInRange('v5.2.0', '4.21.0', '5.1.0')).toBe(false);
  });
});

describe('formatUpdate', () => {
  it('renders the documented shape', () => {
    const update = buildUpdate(express, packument);
    if (update === undefined) {
      throw new Error('expected an available update');
    }

    const rendered = formatUpdate(update);
    expect(rendered).toContain('express');
    expect(rendered).toContain('Current:\n4.21.2');
    expect(rendered).toContain('Risk:\nHigh');
  });
});
