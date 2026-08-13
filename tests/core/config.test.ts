import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigurationError, DEFAULT_CONFIG, loadConfig, parseConfig } from '@openupgrade/core';

const directories: string[] = [];

async function createProject(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'openupgrade-config-'));
  directories.push(root);
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(root, name), content, 'utf8');
  }
  return root;
}

afterEach(() => {
  directories.length = 0;
});

describe('parseConfig', () => {
  it('returns the defaults for empty input', () => {
    expect(parseConfig(undefined)).toEqual(DEFAULT_CONFIG);
  });

  it('caps repair attempts at three, matching the documented limit', () => {
    expect(() => parseConfig({ upgrade: { maxRepairAttempts: 4 } })).toThrow(ConfigurationError);
    expect(parseConfig({ upgrade: { maxRepairAttempts: 2 } }).upgrade.maxRepairAttempts).toBe(2);
  });

  it('accepts the documented model section', () => {
    const config = parseConfig({ model: { provider: 'ollama', name: 'qwen3' } });

    expect(config.model.provider).toBe('ollama');
    expect(config.model.model).toBe('qwen3');
  });

  it('rejects an unknown provider', () => {
    expect(() => parseConfig({ model: { provider: 'hal9000' } })).toThrow(ConfigurationError);
  });

  it('rejects unknown top-level fields rather than ignoring them', () => {
    expect(() => parseConfig({ modle: {} })).toThrow(/unknown fields/);
  });

  it('rejects a non-object configuration', () => {
    expect(() => parseConfig('nope')).toThrow(ConfigurationError);
  });

  it('validates execution settings', () => {
    expect(() => parseConfig({ execution: { provider: 'vm' } })).toThrow(ConfigurationError);
    expect(parseConfig({ execution: { provider: 'local' } }).execution.provider).toBe('local');
  });
});

describe('loadConfig', () => {
  it('falls back to the defaults when no file exists', async () => {
    const root = await createProject({});
    expect(await loadConfig(root)).toEqual(DEFAULT_CONFIG);
  });

  it('reads YAML configuration', async () => {
    const root = await createProject({
      'openupgrade.yml': 'model:\n  provider: ollama\n  name: qwen3\n',
    });

    const config = await loadConfig(root);
    expect(config.model.provider).toBe('ollama');
    expect(config.model.model).toBe('qwen3');
  });

  it('reads JSON configuration', async () => {
    const root = await createProject({
      'openupgrade.json': JSON.stringify({ upgrade: { allowMajor: false } }),
    });

    expect((await loadConfig(root)).upgrade.allowMajor).toBe(false);
  });
});
