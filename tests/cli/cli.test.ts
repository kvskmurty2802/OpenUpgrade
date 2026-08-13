import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EXIT_SUCCESS,
  EXIT_USAGE_ERROR,
  buildProgram,
  readCliVersion,
  run,
  runAnalyze,
  type CliIo,
} from '@openupgrade/cli';

function createIo(): CliIo & { readonly out: string[]; readonly err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    stdout: (line) => out.push(line),
    stderr: (line) => err.push(line),
  };
}

describe('run', () => {
  it('prints help when no arguments are given', async () => {
    const io = createIo();

    await expect(run([], io)).resolves.toBe(EXIT_SUCCESS);
    expect(io.out.join('\n')).toContain('Usage: openupgrade');
    expect(io.err).toEqual([]);
  });

  it.each(['-h', '--help'])('prints help for %s', async (flag) => {
    const io = createIo();

    await expect(run([flag], io)).resolves.toBe(EXIT_SUCCESS);
    expect(io.out.join('\n')).toContain('AI dependency migration agent');
  });

  it.each(['-v', '--version'])('prints the package version for %s', async (flag) => {
    const io = createIo();

    await expect(run([flag], io)).resolves.toBe(EXIT_SUCCESS);
    expect(io.out.join('\n')).toContain(readCliVersion());
  });

  it('reports an unknown command with a usage exit code', async () => {
    const io = createIo();

    await expect(run(['teleport'], io)).resolves.toBe(EXIT_USAGE_ERROR);
    expect(io.err.join('\n')).toContain('unknown command');
  });

  it('rejects an invalid provider choice', async () => {
    const io = createIo();

    await expect(run(['upgrade', '--provider', 'hal9000'], io)).resolves.toBe(EXIT_USAGE_ERROR);
    expect(io.err.join('\n')).toContain('provider must be one of');
  });
});

describe('buildProgram', () => {
  it('registers the documented commands', () => {
    const program = buildProgram(createIo(), () => undefined);

    expect(program.commands.map((command) => command.name()).sort()).toEqual([
      'analyze',
      'benchmark',
      'upgrade',
    ]);
  });
});

describe('runAnalyze', () => {
  it('reports a project without contacting the registry', async () => {
    const root = await mkdtemp(join(tmpdir(), 'openupgrade-cli-'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({ name: 'demo', dependencies: { express: '^4.21.0' } }),
      'utf8',
    );
    const io = createIo();

    await expect(runAnalyze({ path: root, io, offline: true })).resolves.toBe(0);
    expect(io.out.join('\n')).toContain('Framework:\nExpress');
  });

  it('emits JSON when asked', async () => {
    const root = await mkdtemp(join(tmpdir(), 'openupgrade-cli-'));
    await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'demo' }), 'utf8');
    const io = createIo();

    await runAnalyze({ path: root, io, offline: true, json: true });

    expect(() => {
      JSON.parse(io.out.join('\n'));
    }).not.toThrow();
  });
});

describe('readCliVersion', () => {
  it('returns a semantic version string', () => {
    expect(readCliVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });
});
