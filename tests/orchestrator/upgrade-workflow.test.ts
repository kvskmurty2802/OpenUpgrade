import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  type CommandRequest,
  type CommandResult,
  type DependencyUpdate,
  type ExecutionProvider,
  type ProjectAnalysis,
} from '@openupgrade/core';
import type { CompletionResponse, ModelProvider } from '@openupgrade/ai-engine';
import { type MigrationSourceCollector, analyzeProject } from '@openupgrade/dependency-engine';
import { bumpManifestDependency, bumpRange, runUpgradeWorkflow } from '@openupgrade/orchestrator';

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

const manifest = JSON.stringify(
  {
    name: 'demo',
    version: '1.0.0',
    scripts: { test: 'node --test' },
    dependencies: { express: '^4.21.0' },
  },
  null,
  2,
);

async function createProject(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'openupgrade-workflow-'));
  await writeFile(join(root, 'package.json'), `${manifest}\n`, 'utf8');
  await writeFile(join(root, 'index.js'), "require('express');\n", 'utf8');
  return root;
}

/** Executor that succeeds unless a step name is listed as failing. */
function fakeExecutor(failing: readonly string[] = []): ExecutionProvider & {
  readonly calls: CommandRequest[];
} {
  const calls: CommandRequest[] = [];
  return {
    calls,
    name: 'fake',
    prepare: async () => Promise.resolve(),
    run: async (request: CommandRequest): Promise<CommandResult> => {
      calls.push(request);
      const label = request.args.join(' ');
      const shouldFail = failing.some((entry) => label.includes(entry));
      return Promise.resolve({
        command: request.command,
        args: request.args,
        exitCode: shouldFail ? 1 : 0,
        stdout: '',
        stderr: shouldFail ? 'AssertionError: expected 200' : '',
        durationMs: 1,
        timedOut: false,
      });
    },
    dispose: async () => Promise.resolve(),
  };
}

/** Provider that answers the migration analysis, then stops calling tools. */
function fakeProvider(): ModelProvider & { requests: number } {
  const provider = {
    requests: 0,
    name: 'fake',
    model: 'fake-1',
    complete: async (): Promise<CompletionResponse> => {
      provider.requests += 1;
      return Promise.resolve({
        message: {
          role: 'assistant' as const,
          content:
            provider.requests === 1
              ? '{"summary":"Express 5 changes async errors","breakingChanges":[]}'
              : 'No source changes were required.',
          toolCalls: [],
        },
        usage: { inputTokens: 10, outputTokens: 5 },
      });
    },
  };
  return provider;
}

/** Collector that returns fixed evidence without touching the network. */
function fakeCollector(): MigrationSourceCollector {
  return {
    collect: async () =>
      Promise.resolve([{ kind: 'release-notes' as const, content: '# 5.0.0\nAsync errors' }]),
  } as unknown as MigrationSourceCollector;
}

describe('bumpRange', () => {
  it('preserves the range operator', () => {
    expect(bumpRange('^4.21.0', '5.1.0')).toBe('^5.1.0');
    expect(bumpRange('~4.21.0', '5.1.0')).toBe('~5.1.0');
    expect(bumpRange('>=4.21.0', '5.1.0')).toBe('>=5.1.0');
  });

  it('keeps a pinned version pinned', () => {
    expect(bumpRange('4.21.0', '5.1.0')).toBe('5.1.0');
  });

  it('replaces a compound range with a caret range', () => {
    expect(bumpRange('^4 || ^5', '6.0.0')).toBe('^6.0.0');
  });

  it('leaves a wildcard alone', () => {
    expect(bumpRange('*', '5.1.0')).toBe('*');
  });
});

describe('bumpManifestDependency', () => {
  it('rewrites only the target declaration', async () => {
    const root = await createProject();

    const result = await bumpManifestDependency(root, 'express', 'dependencies', '5.1.0');
    const written = await readFile(join(root, 'package.json'), 'utf8');

    expect(result).toEqual({ previousRange: '^4.21.0', newRange: '^5.1.0' });
    expect(written).toContain('"express": "^5.1.0"');
    expect(written).toContain('"name": "demo"');
    expect(written.endsWith('\n')).toBe(true);
  });

  it('fails clearly when the dependency is absent', async () => {
    const root = await createProject();

    await expect(bumpManifestDependency(root, 'fastify', 'dependencies', '5.0.0')).rejects.toThrow(
      /not declared/,
    );
  });
});

describe('runUpgradeWorkflow', () => {
  async function analysisFor(root: string): Promise<ProjectAnalysis> {
    return analyzeProject(root);
  }

  it('bumps, validates and reports success', async () => {
    const root = await createProject();
    const executor = fakeExecutor();

    const result = await runUpgradeWorkflow({
      analysis: await analysisFor(root),
      update,
      config: DEFAULT_CONFIG,
      provider: fakeProvider(),
      executor,
      sourceCollector: fakeCollector(),
    });

    expect(result.outcome).toBe('succeeded');
    expect(result.repairAttempts).toBe(0);
    expect(await readFile(join(root, 'package.json'), 'utf8')).toContain('"express": "^5.1.0"');
    expect(executor.calls[0]?.args).toEqual(['install']);
    expect(result.migration?.summary).toContain('Express 5');
  });

  it('stops without a pull request when install fails', async () => {
    const root = await createProject();

    const result = await runUpgradeWorkflow({
      analysis: await analysisFor(root),
      update,
      config: DEFAULT_CONFIG,
      provider: fakeProvider(),
      executor: fakeExecutor(['install']),
      sourceCollector: fakeCollector(),
    });

    expect(result.outcome).toBe('validation-failed');
    expect(result.message).toContain('failed');
  });

  it('exhausts the repair budget and refuses to continue', async () => {
    const root = await createProject();
    const provider = fakeProvider();

    const result = await runUpgradeWorkflow({
      analysis: await analysisFor(root),
      update,
      config: DEFAULT_CONFIG,
      provider,
      executor: fakeExecutor(['run test']),
      sourceCollector: fakeCollector(),
    });

    expect(result.outcome).toBe('validation-failed');
    expect(result.repairAttempts).toBe(DEFAULT_CONFIG.upgrade.maxRepairAttempts);
    expect(result.message).toContain('No pull request was created');
  });

  it('reports a dry run without validating', async () => {
    const root = await createProject();
    const executor = fakeExecutor();

    const result = await runUpgradeWorkflow({
      analysis: await analysisFor(root),
      update,
      config: DEFAULT_CONFIG,
      provider: fakeProvider(),
      executor,
      sourceCollector: fakeCollector(),
      dryRun: true,
    });

    expect(result.outcome).toBe('dry-run');
    expect(result.validation).toBeUndefined();
    expect(executor.calls.map((call) => call.args.join(' '))).toEqual(['install']);
  });
});
