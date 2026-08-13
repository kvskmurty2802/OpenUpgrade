import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CommandRequest, CommandResult, ExecutionProvider } from '@openupgrade/core';
import {
  Agent,
  FileChangeRecorder,
  ToolRegistry,
  assertCommandAllowed,
  createCommandTools,
  createFileTools,
  formatCommandResult,
} from '@openupgrade/ai-engine';
import type { CompletionRequest, CompletionResponse, ModelProvider } from '@openupgrade/ai-engine';

async function createProject(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'openupgrade-tools-'));
  await mkdir(join(root, 'src'), { recursive: true });
  await writeFile(
    join(root, 'src', 'server.ts'),
    "import express from 'express';\n\nexport const app = express();\n",
    'utf8',
  );
  return root;
}

function toolsFor(root: string, dryRun = false) {
  const recorder = new FileChangeRecorder();
  return {
    recorder,
    registry: new ToolRegistry([...createFileTools({ root, recorder, dryRun })]),
  };
}

describe('file tools', () => {
  it('reads a file', async () => {
    const root = await createProject();
    const { registry } = toolsFor(root);

    const result = await registry.execute({
      id: '1',
      name: 'read_file',
      arguments: { path: 'src/server.ts' },
    });

    expect(result.isError).toBe(false);
    expect(result.content).toContain('express()');
  });

  it('refuses to read outside the project', async () => {
    const root = await createProject();
    const { registry } = toolsFor(root);

    const result = await registry.execute({
      id: '1',
      name: 'read_file',
      arguments: { path: '../../etc/passwd' },
    });

    expect(result.isError).toBe(true);
    expect(result.content).toContain('outside the project');
  });

  it('searches source files and reports line numbers', async () => {
    const root = await createProject();
    const { registry } = toolsFor(root);

    const result = await registry.execute({
      id: '1',
      name: 'search_code',
      arguments: { pattern: 'express\\(\\)' },
    });

    expect(result.content).toContain('src/server.ts:3');
  });

  it('applies a unique edit and records the reason', async () => {
    const root = await createProject();
    const { registry, recorder } = toolsFor(root);

    const result = await registry.execute({
      id: '1',
      name: 'modify_file',
      arguments: {
        path: 'src/server.ts',
        find: 'export const app = express();',
        replace: 'export const app = express();\napp.disable("x-powered-by");',
        reason: 'Express 5 migration',
      },
    });

    expect(result.isError).toBe(false);
    expect(await readFile(join(root, 'src', 'server.ts'), 'utf8')).toContain('x-powered-by');
    expect(recorder.list()).toEqual([{ path: 'src/server.ts', reason: 'Express 5 migration' }]);
  });

  it('refuses an ambiguous edit', async () => {
    const root = await createProject();
    await writeFile(join(root, 'src', 'dup.ts'), 'const a = 1;\nconst a = 1;\n', 'utf8');
    const { registry } = toolsFor(root);

    const result = await registry.execute({
      id: '1',
      name: 'modify_file',
      arguments: { path: 'src/dup.ts', find: 'const a = 1;', replace: 'const b = 2;', reason: 'x' },
    });

    expect(result.isError).toBe(true);
    expect(result.content).toContain('appears 2 times');
  });

  it('writes nothing in dry-run mode but still records the change', async () => {
    const root = await createProject();
    const { registry, recorder } = toolsFor(root, true);

    await registry.execute({
      id: '1',
      name: 'modify_file',
      arguments: {
        path: 'src/server.ts',
        find: 'export const app',
        replace: 'export const application',
        reason: 'rename',
      },
    });

    expect(await readFile(join(root, 'src', 'server.ts'), 'utf8')).toContain('export const app =');
    expect(recorder.size).toBe(1);
  });

  it('reports unknown tools instead of throwing', async () => {
    const root = await createProject();
    const { registry } = toolsFor(root);

    const result = await registry.execute({ id: '1', name: 'rm_rf', arguments: {} });
    expect(result.isError).toBe(true);
    expect(result.content).toContain('Unknown tool');
  });
});

describe('assertCommandAllowed', () => {
  it('allows the documented commands', () => {
    expect(() => {
      assertCommandAllowed('npm', ['run', 'build']);
    }).not.toThrow();
  });

  it('refuses commands outside the allowlist', () => {
    expect(() => {
      assertCommandAllowed('curl', ['https://example.test']);
    }).toThrow(/not allowed/);
  });

  it('refuses shell metacharacters in arguments', () => {
    expect(() => {
      assertCommandAllowed('npm', ['run', 'build; rm -rf /']);
    }).toThrow(/metacharacters/);
  });

  it('refuses publishing and authentication subcommands', () => {
    expect(() => {
      assertCommandAllowed('npm', ['publish']);
    }).toThrow(/not permitted/);
    expect(() => {
      assertCommandAllowed('npm', ['--registry', 'x', 'login']);
    }).toThrow(/not permitted/);
  });
});

describe('command tools', () => {
  const analysis = {
    root: '/project',
    manifest: {},
    packageManager: 'npm' as const,
    typescript: { enabled: false },
    frameworks: [],
    dependencies: [],
    scripts: { test: 'vitest run' },
    isMonorepo: false,
  };

  function fakeExecutor(result: Partial<CommandResult> = {}): ExecutionProvider {
    return {
      name: 'fake',
      prepare: async () => Promise.resolve(),
      run: async (request: CommandRequest) =>
        Promise.resolve({
          command: request.command,
          args: request.args,
          exitCode: 0,
          stdout: 'ok',
          stderr: '',
          durationMs: 1,
          timedOut: false,
          ...result,
        }),
      dispose: async () => Promise.resolve(),
    };
  }

  it('runs an allowed command through the executor', async () => {
    const registry = new ToolRegistry([
      ...createCommandTools({ executor: fakeExecutor(), analysis }),
    ]);

    const result = await registry.execute({
      id: '1',
      name: 'run_command',
      arguments: { command: 'npm', args: ['run', 'build'] },
    });

    expect(result.content).toContain('Command succeeded');
  });

  it('refuses a command outside the allowlist', async () => {
    const registry = new ToolRegistry([
      ...createCommandTools({ executor: fakeExecutor(), analysis }),
    ]);

    const result = await registry.execute({
      id: '1',
      name: 'run_command',
      arguments: { command: 'bash', args: ['-c', 'echo hi'] },
    });

    expect(result.isError).toBe(true);
  });

  it('reports when the project has no test script', async () => {
    const registry = new ToolRegistry([
      ...createCommandTools({ executor: fakeExecutor(), analysis: { ...analysis, scripts: {} } }),
    ]);

    const result = await registry.execute({ id: '1', name: 'run_tests', arguments: {} });
    expect(result.content).toContain('no "test" script');
  });

  it('redacts secrets from command output', () => {
    const formatted = formatCommandResult(
      {
        command: 'npm',
        args: ['install'],
        exitCode: 1,
        stdout: 'token ghp_abcdefghijklmnopqrstuvwxyz0123456789',
        stderr: '',
        durationMs: 1,
        timedOut: false,
      },
      [],
    );

    expect(formatted).toContain('[redacted]');
    expect(formatted).toContain('failed with exit code 1');
  });
});

describe('Agent', () => {
  function scriptedProvider(responses: readonly CompletionResponse[]): ModelProvider {
    let index = 0;
    return {
      name: 'fake',
      model: 'fake-1',
      complete: async (_request: CompletionRequest) => {
        const response = responses[Math.min(index, responses.length - 1)];
        index += 1;
        if (response === undefined) {
          throw new Error('the scripted provider ran out of responses');
        }
        return Promise.resolve(response);
      },
    };
  }

  it('executes tool calls and stops when the model stops calling tools', async () => {
    const root = await createProject();
    const { registry } = toolsFor(root);

    const agent = new Agent({
      provider: scriptedProvider([
        {
          message: {
            role: 'assistant',
            content: '',
            toolCalls: [{ id: '1', name: 'read_file', arguments: { path: 'src/server.ts' } }],
          },
        },
        { message: { role: 'assistant', content: 'done', toolCalls: [] } },
      ]),
      tools: registry,
      maxSteps: 5,
    });

    const result = await agent.run('system', 'user');

    expect(result.finalMessage).toBe('done');
    expect(result.steps).toBe(2);
    expect(result.exhausted).toBe(false);
    expect(result.toolCalls).toHaveLength(1);
  });

  it('stops at the step limit rather than looping forever', async () => {
    const root = await createProject();
    const { registry } = toolsFor(root);

    const agent = new Agent({
      provider: scriptedProvider([
        {
          message: {
            role: 'assistant',
            content: '',
            toolCalls: [{ id: '1', name: 'read_file', arguments: { path: 'src/server.ts' } }],
          },
        },
      ]),
      tools: registry,
      maxSteps: 3,
    });

    const result = await agent.run('system', 'user');

    expect(result.exhausted).toBe(true);
    expect(result.steps).toBe(3);
    expect(result.usage.requests).toBe(3);
  });
});
