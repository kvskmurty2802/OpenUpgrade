import { describe, expect, it, vi } from 'vitest';
import type { UpgradeResult } from '@openupgrade/core';
import {
  GitHubClient,
  buildAuthenticatedPushUrl,
  buildPullRequestBody,
  buildPullRequestLabels,
  buildPullRequestTitle,
  parseRepositoryRef,
} from '@openupgrade/github-engine';

const result: UpgradeResult = {
  update: {
    name: 'express',
    kind: 'dependencies',
    currentRange: '^4.21.0',
    currentVersion: '4.21.2',
    targetVersion: '5.1.0',
    latestVersion: '5.1.0',
    updateKind: 'major',
    risk: 'high',
    riskFactors: ['Major version change', 'Runtime dependency'],
  },
  outcome: 'succeeded',
  risk: 'high',
  changes: [{ path: 'src/routes/user.ts', reason: 'Express 5 async handling migration' }],
  repairAttempts: 1,
  validation: {
    passed: true,
    durationMs: 1000,
    steps: [
      { name: 'test', skipped: false, passed: true },
      { name: 'lint', skipped: true, passed: true },
    ],
  },
  usage: { provider: 'anthropic', model: 'claude-sonnet-4-5', requests: 4 },
  migration: {
    packageName: 'express',
    fromVersion: '4.21.2',
    toVersion: '5.1.0',
    summary: 'Express 5 changes async error handling.',
    breakingChanges: [
      {
        title: 'Async error handling',
        description: 'Rejected promises now reach the error handler.',
        affectedApis: ['app.get'],
        remediation: 'Remove manual try/catch wrappers.',
      },
    ],
    sources: [{ kind: 'release-notes', content: 'notes' }],
    incomplete: false,
  },
};

describe('parseRepositoryRef', () => {
  it.each([
    'https://github.com/expressjs/express.git',
    'git@github.com:expressjs/express.git',
    'ssh://git@github.com/expressjs/express',
    'expressjs/express',
  ])('parses %s', (remote) => {
    expect(parseRepositoryRef(remote)).toEqual({ owner: 'expressjs', repo: 'express' });
  });

  it('returns nothing for an unrecognised remote', () => {
    expect(parseRepositoryRef('https://example.test/thing')).toBeUndefined();
  });
});

describe('buildAuthenticatedPushUrl', () => {
  it('embeds the token in a form redactSecrets can strip', () => {
    const url = buildAuthenticatedPushUrl({ owner: 'a', repo: 'b' }, 'ghs_token_value');

    expect(url).toBe('https://x-access-token:ghs_token_value@github.com/a/b.git');
  });
});

describe('pull request rendering', () => {
  it('builds a descriptive title', () => {
    expect(buildPullRequestTitle(result)).toBe('Upgrade express from 4.21.2 to 5.1.0');
  });

  it('documents the change, the reasoning and the validation', () => {
    const body = buildPullRequestBody(result);

    expect(body).toContain('**express** `4.21.2` → `5.1.0`');
    expect(body).toContain('**Risk:** High');
    expect(body).toContain('Express 5 changes async error handling.');
    expect(body).toContain('src/routes/user.ts');
    expect(body).toContain('✓ test');
    expect(body).toContain('– lint (no script)');
    expect(body).toContain('anthropic / claude-sonnet-4-5');
    expect(body).toContain('AI repair attempts: 1');
  });

  it('warns when no migration evidence was found', () => {
    const { migration } = result;
    if (migration === undefined) {
      throw new Error('the fixture must carry migration knowledge');
    }

    const body = buildPullRequestBody({
      ...result,
      migration: { ...migration, incomplete: true, breakingChanges: [] },
    });

    expect(body).toContain('No release notes or changelog could be found');
  });

  it('labels the risk and semver level', () => {
    expect(buildPullRequestLabels(result)).toEqual(['dependencies', 'risk:high', 'semver:major']);
  });
});

describe('GitHubClient', () => {
  it('reads the default branch', async () => {
    const fetchImpl = vi.fn(async () =>
      Promise.resolve(new Response(JSON.stringify({ default_branch: 'main' }))),
    ) as unknown as typeof fetch;

    const client = new GitHubClient({ token: 'ghs_token_value_1234', fetchImpl });

    expect(await client.getDefaultBranch({ owner: 'a', repo: 'b' })).toBe('main');
  });

  it('creates a pull request and returns its URL', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            init?.method === 'POST' ? { number: 7, html_url: 'https://github.com/a/b/pull/7' } : {},
          ),
        ),
      ),
    ) as unknown as typeof fetch;

    const client = new GitHubClient({ token: 'ghs_token_value_1234', fetchImpl });
    const pullRequest = await client.createPullRequest({
      ref: { owner: 'a', repo: 'b' },
      title: 'Upgrade',
      body: 'body',
      head: 'upgrade/express-4-to-5',
      base: 'main',
    });

    expect(pullRequest).toEqual({ number: 7, url: 'https://github.com/a/b/pull/7' });
  });

  it('reports a failed request without leaking the token', async () => {
    const fetchImpl = vi.fn(async () =>
      Promise.resolve(new Response('bad token ghs_token_value_1234', { status: 403 })),
    ) as unknown as typeof fetch;

    const client = new GitHubClient({ token: 'ghs_token_value_1234', fetchImpl });

    await expect(client.getDefaultBranch({ owner: 'a', repo: 'b' })).rejects.toThrow(
      /\[redacted\]/,
    );
  });
});
