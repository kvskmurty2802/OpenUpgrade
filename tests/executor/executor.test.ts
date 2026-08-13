import { describe, expect, it, vi } from 'vitest';
import type {
  CommandRequest,
  CommandResult,
  ExecutionProvider,
  ProjectAnalysis,
} from '@openupgrade/core';
import { spawnCommand } from '@openupgrade/core';
import {
  DockerExecutor,
  LocalExecutor,
  createExecutor,
  formatValidationFailure,
  resolveStepScript,
  runValidation,
} from '@openupgrade/executor';

const analysis: ProjectAnalysis = {
  root: '/project',
  manifest: {},
  packageManager: 'npm',
  lockFile: 'package-lock.json',
  typescript: { enabled: true },
  frameworks: [],
  dependencies: [],
  scripts: { test: 'vitest run', build: 'tsc', typecheck: 'tsc --noEmit' },
  isMonorepo: false,
};

function recordingExecutor(
  failing: readonly string[] = [],
): ExecutionProvider & { readonly calls: CommandRequest[] } {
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
        stdout: shouldFail ? '' : 'ok',
        stderr: shouldFail ? 'TS2345: type error' : '',
        durationMs: 1,
        timedOut: false,
      });
    },
    dispose: async () => Promise.resolve(),
  };
}

describe('spawnCommand', () => {
  it('captures stdout and the exit code', async () => {
    const result = await spawnCommand({
      command: process.execPath,
      args: ['-e', 'process.stdout.write("hello")'],
      timeoutMs: 30_000,
    });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe('hello');
    expect(result.timedOut).toBe(false);
  });

  it('reports a non-zero exit code', async () => {
    const result = await spawnCommand({
      command: process.execPath,
      args: ['-e', 'process.exit(3)'],
      timeoutMs: 30_000,
    });

    expect(result.exitCode).toBe(3);
  });

  it('kills a command that exceeds its timeout', async () => {
    const result = await spawnCommand({
      command: process.execPath,
      args: ['-e', 'setTimeout(() => undefined, 10000)'],
      timeoutMs: 250,
    });

    expect(result.timedOut).toBe(true);
  });

  it('reports a missing program instead of throwing', async () => {
    const result = await spawnCommand({
      command: 'definitely-not-a-real-program',
      args: [],
      timeoutMs: 5_000,
    });

    expect(result.exitCode).toBe(127);
  });
});

describe('resolveStepScript', () => {
  it('finds the script a step should run', () => {
    expect(resolveStepScript(analysis, 'typecheck')).toBe('typecheck');
    expect(resolveStepScript(analysis, 'lint')).toBeUndefined();
  });
});

describe('runValidation', () => {
  it('runs npm ci when a lock file exists', async () => {
    const executor = recordingExecutor();
    await runValidation({ executor, analysis, steps: ['install'] });

    expect(executor.calls[0]?.args).toEqual(['ci']);
  });

  it('falls back to npm install without a lock file', async () => {
    const executor = recordingExecutor();
    const { lockFile: _lockFile, ...withoutLock } = analysis;
    await runValidation({ executor, analysis: withoutLock, steps: ['install'] });

    expect(executor.calls[0]?.args).toEqual(['install']);
  });

  it('skips steps the project has no script for', async () => {
    const executor = recordingExecutor();
    const report = await runValidation({ executor, analysis, steps: ['lint'] });

    expect(report.steps[0]).toEqual({ name: 'lint', skipped: true, passed: true });
    expect(report.passed).toBe(true);
    expect(executor.calls).toHaveLength(0);
  });

  it('stops at the first gating failure', async () => {
    const executor = recordingExecutor(['run typecheck']);
    const report = await runValidation({
      executor,
      analysis,
      steps: ['typecheck', 'test', 'build'],
    });

    expect(report.passed).toBe(false);
    expect(report.steps).toHaveLength(1);
  });

  it('does not fail the run on an audit finding', async () => {
    const executor = recordingExecutor(['audit']);
    const report = await runValidation({ executor, analysis, steps: ['test', 'audit'] });

    expect(report.passed).toBe(true);
    expect(report.steps.at(-1)?.passed).toBe(false);
  });

  it('summarises failures for the repair agent', async () => {
    const executor = recordingExecutor(['run typecheck']);
    const report = await runValidation({ executor, analysis, steps: ['typecheck'] });

    expect(formatValidationFailure(report)).toContain('TS2345');
  });
});

describe('createExecutor', () => {
  const config = {
    provider: 'docker' as const,
    image: 'node:22-bookworm-slim',
    network: 'default' as const,
    timeoutMs: 1_000,
    memory: '2g',
  };

  it('builds a Docker executor by default', () => {
    expect(createExecutor({ root: '/project', config }).name).toBe('docker');
  });

  it('builds a local executor when selected', () => {
    expect(
      createExecutor({ root: '/project', config: { ...config, provider: 'local' } }).name,
    ).toBe('local');
  });
});

describe('LocalExecutor', () => {
  it('runs a command in the project root', async () => {
    const executor = new LocalExecutor({ root: process.cwd() });
    const result = await executor.run({
      command: process.execPath,
      args: ['-e', 'process.stdout.write("local")'],
    });

    expect(result.stdout).toBe('local');
    await executor.dispose();
  });
});

describe('DockerExecutor', () => {
  it('reports a clear error when Docker is unavailable', async () => {
    const executor = new DockerExecutor({ root: process.cwd(), dockerPath: 'not-docker' });

    await expect(executor.prepare()).rejects.toThrow(/Docker is not available/);
    await executor.dispose();
  });

  it('refuses to run after disposal', async () => {
    const executor = new DockerExecutor({ root: process.cwd(), dockerPath: 'not-docker' });
    await executor.dispose();

    await expect(executor.run({ command: 'npm', args: ['test'] })).rejects.toThrow(
      /already been destroyed/,
    );
  });

  it('names a unique container per instance', () => {
    const first = new DockerExecutor({ root: process.cwd() });
    const second = new DockerExecutor({ root: process.cwd() });

    expect(first.containerName).not.toBe(second.containerName);
    expect(first.containerName).toMatch(/^openupgrade-/);
    vi.clearAllMocks();
  });
});
