import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatBenchmarkReport, loadBenchmarkCases } from '@openupgrade/benchmark';

describe('loadBenchmarkCases', () => {
  it('reads well formed cases and drops incomplete ones', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'openupgrade-bench-'));
    const path = join(directory, 'cases.json');
    await writeFile(
      path,
      JSON.stringify([
        {
          id: 'express-4-to-5',
          project: 'fixtures/express-app',
          packageName: 'express',
          fromVersion: '4.21.2',
          toVersion: '5.1.0',
        },
        { id: 'incomplete' },
      ]),
      'utf8',
    );

    const { cases, baseDirectory } = await loadBenchmarkCases(path);

    expect(cases).toHaveLength(1);
    expect(cases[0]?.id).toBe('express-4-to-5');
    expect(baseDirectory).toBe(directory);
  });

  it('reads the case file shipped with the repository', async () => {
    const { cases } = await loadBenchmarkCases('benchmarks/cases.json');

    expect(cases.map((entry) => entry.id)).toContain('express-4-to-5');
  });
});

describe('formatBenchmarkReport', () => {
  it('summarises the run', () => {
    const rendered = formatBenchmarkReport({
      total: 2,
      succeeded: 1,
      successRate: 0.5,
      durationMs: 12_000,
      results: [
        {
          id: 'express-4-to-5',
          packageName: 'express',
          outcome: 'succeeded',
          succeeded: true,
          filesChanged: 2,
          repairAttempts: 1,
          modelRequests: 6,
          durationMs: 8_000,
        },
        {
          id: 'react-18-to-19',
          packageName: 'react',
          outcome: 'validation-failed',
          succeeded: false,
          filesChanged: 3,
          repairAttempts: 3,
          modelRequests: 12,
          durationMs: 4_000,
        },
      ],
    });

    expect(rendered).toContain('OpenUpgrade Benchmark');
    expect(rendered).toContain('Success rate: 50.0%');
    expect(rendered).toContain('express-4-to-5');
  });

  it('handles an empty run', () => {
    expect(
      formatBenchmarkReport({
        total: 0,
        succeeded: 0,
        successRate: 0,
        durationMs: 0,
        results: [],
      }),
    ).toContain('No cases were run.');
  });
});
