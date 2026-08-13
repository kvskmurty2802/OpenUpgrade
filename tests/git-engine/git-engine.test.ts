import { describe, expect, it } from 'vitest';
import type { DependencyUpdate } from '@openupgrade/core';
import {
  buildCommitMessage,
  buildDiffSummary,
  buildUpgradeBranchName,
  parseNumstat,
  shortenVersion,
  slugifyPackageName,
} from '@openupgrade/git-engine';

const update: DependencyUpdate = {
  name: 'express',
  kind: 'dependencies',
  currentRange: '^4.21.0',
  currentVersion: '4.21.2',
  targetVersion: '5.1.0',
  latestVersion: '5.1.0',
  updateKind: 'major',
  risk: 'high',
  riskFactors: ['Major version change'],
};

describe('slugifyPackageName', () => {
  it('flattens scoped names', () => {
    expect(slugifyPackageName('@angular/core')).toBe('angular-core');
  });

  it('strips characters a git ref cannot carry', () => {
    expect(slugifyPackageName('weird~name^')).toBe('weird-name');
  });
});

describe('shortenVersion', () => {
  it('reduces a version to its major', () => {
    expect(shortenVersion('5.1.0')).toBe('5');
    expect(shortenVersion('^4.21.2')).toBe('4');
  });
});

describe('buildUpgradeBranchName', () => {
  it('uses the documented format for a major upgrade', () => {
    expect(buildUpgradeBranchName(update)).toBe('upgrade/express-4-to-5');
  });

  it('keeps the minor when the major does not change', () => {
    expect(
      buildUpgradeBranchName({
        ...update,
        currentVersion: '4.20.0',
        targetVersion: '4.21.2',
        updateKind: 'minor',
      }),
    ).toBe('upgrade/express-4.20-to-4.21');
  });

  it('handles scoped packages', () => {
    expect(buildUpgradeBranchName({ ...update, name: '@angular/core' })).toBe(
      'upgrade/angular-core-4-to-5',
    );
  });
});

describe('buildCommitMessage', () => {
  it('writes a conventional commit that explains each change', () => {
    const message = buildCommitMessage({
      update,
      changes: [{ path: 'src/app.ts', reason: 'async error handling' }],
      stat: { files: 1, insertions: 4, deletions: 2 },
    });

    expect(message).toContain('chore(deps)!: upgrade express from 4.21.2 to 5.1.0');
    expect(message).toContain('- src/app.ts: async error handling');
    expect(message).toContain('1 file(s) changed, 4 insertion(s), 2 deletion(s)');
    expect(message).toContain('BREAKING CHANGE');
  });

  it('omits the breaking marker for a minor upgrade', () => {
    const message = buildCommitMessage({
      update: { ...update, updateKind: 'minor' },
      changes: [],
    });

    expect(message).toContain('chore(deps): upgrade');
    expect(message).not.toContain('BREAKING CHANGE');
  });
});

describe('buildDiffSummary', () => {
  it('describes an empty change set', () => {
    expect(buildDiffSummary([])).toBe('No source changes were required.');
  });

  it('lists changed files', () => {
    expect(buildDiffSummary([{ path: 'a.ts', reason: 'x' }])).toBe('1 file(s) changed: a.ts');
  });
});

describe('parseNumstat', () => {
  it('sums insertions and deletions', () => {
    expect(parseNumstat('3\t1\tsrc/a.ts\n10\t0\tsrc/b.ts')).toEqual({
      files: 2,
      insertions: 13,
      deletions: 1,
    });
  });

  it('tolerates binary entries', () => {
    expect(parseNumstat('-\t-\timage.png')).toEqual({
      files: 1,
      insertions: 0,
      deletions: 0,
    });
  });

  it('returns zeroes for an empty diff', () => {
    expect(parseNumstat('')).toEqual({ files: 0, insertions: 0, deletions: 0 });
  });
});
