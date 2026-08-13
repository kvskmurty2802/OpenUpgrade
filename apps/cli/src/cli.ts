import { Command, CommanderError, InvalidArgumentError } from 'commander';
import { isOpenUpgradeError } from '@openupgrade/core';
import type { ExecutionProviderName, ModelProviderName } from '@openupgrade/core';
import { runAnalyze } from './commands/analyze.js';
import {
  BENCHMARK_DEFAULT_CASES,
  benchmarkOptions,
  runBenchmarkCommand,
} from './commands/benchmark.js';
import { runUpgradeCommand } from './commands/upgrade.js';
import { defaultIo, type CliIo } from './io.js';
import { readCliVersion } from './version.js';

export const EXIT_SUCCESS = 0;
export const EXIT_FAILURE = 1;
export const EXIT_USAGE_ERROR = 2;

const MODEL_PROVIDERS: readonly ModelProviderName[] = [
  'auto',
  'openai',
  'anthropic',
  'gemini',
  'ollama',
  'openai-compatible',
];

function parseChoice<T extends string>(allowed: readonly T[], label: string): (value: string) => T {
  return (value: string): T => {
    if (!allowed.includes(value as T)) {
      throw new InvalidArgumentError(`${label} must be one of: ${allowed.join(', ')}`);
    }
    return value as T;
  };
}

function parsePositiveInteger(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new InvalidArgumentError('must be a positive integer');
  }
  return parsed;
}

interface AnalyzeCliOptions {
  readonly offline?: boolean;
  readonly json?: boolean;
}

interface UpgradeCliOptions {
  readonly path: string;
  readonly dryRun?: boolean;
  /** Commander maps `--no-pull-request` to `pullRequest: false`. */
  readonly pullRequest?: boolean;
  readonly limit?: number;
  readonly provider?: ModelProviderName;
  readonly model?: string;
  readonly executor?: ExecutionProviderName;
  readonly verbose?: boolean;
}

/**
 * Builds the command tree.
 *
 * Commander does not propagate action return values, so commands report their
 * exit code through `reportExitCode`.
 */
export function buildProgram(io: CliIo, reportExitCode: (code: number) => void): Command {
  const program = new Command();

  program
    .name('openupgrade')
    .description('AI dependency migration agent for Node.js projects')
    .version(readCliVersion(), '-v, --version')
    .configureOutput({
      writeOut: (text) => {
        io.stdout(text.trimEnd());
      },
      writeErr: (text) => {
        io.stderr(text.trimEnd());
      },
    })
    .exitOverride();

  program
    .command('analyze')
    .description('Analyse a project and list available dependency updates')
    .argument('[path]', 'project directory', '.')
    .option('--offline', 'skip registry lookups')
    .option('--json', 'print machine readable output')
    .action(async (path: string, options: AnalyzeCliOptions) => {
      reportExitCode(
        await runAnalyze({
          path,
          io,
          ...(options.offline === undefined ? {} : { offline: options.offline }),
          ...(options.json === undefined ? {} : { json: options.json }),
        }),
      );
    });

  program
    .command('upgrade')
    .description('Upgrade dependencies, validate the result and open a pull request')
    .argument('[package]', 'a single package to upgrade')
    .option('-C, --path <path>', 'project directory', '.')
    .option('--dry-run', 'report the changes without writing or committing them')
    .option('--no-pull-request', 'commit the upgrade but do not open a pull request')
    .option('--limit <count>', 'maximum packages to upgrade in one run', parsePositiveInteger)
    .option('--provider <provider>', 'model provider', parseChoice(MODEL_PROVIDERS, 'provider'))
    .option('--model <model>', 'model identifier')
    .option(
      '--executor <executor>',
      'execution provider',
      parseChoice(['docker', 'local'] as const, 'executor'),
    )
    .option('--verbose', 'print debug logging')
    .action(async (packageName: string | undefined, options: UpgradeCliOptions) => {
      reportExitCode(
        await runUpgradeCommand({
          path: options.path,
          io,
          ...(packageName === undefined ? {} : { packageName }),
          ...(options.dryRun === undefined ? {} : { dryRun: options.dryRun }),
          ...(options.pullRequest === false ? { noPullRequest: true } : {}),
          ...(options.limit === undefined ? {} : { limit: options.limit }),
          ...(options.provider === undefined ? {} : { provider: options.provider }),
          ...(options.model === undefined ? {} : { model: options.model }),
          ...(options.executor === undefined ? {} : { executor: options.executor }),
          ...(options.verbose === undefined ? {} : { verbose: options.verbose }),
        }),
      );
    });

  program
    .command('benchmark')
    .description('Run the OpenUpgrade benchmark suite')
    .argument('[cases]', 'path to the benchmark case file', BENCHMARK_DEFAULT_CASES)
    .option(
      '--executor <executor>',
      'execution provider',
      parseChoice(['docker', 'local'] as const, 'executor'),
    )
    .option('--json', 'print machine readable output')
    .option('--verbose', 'print debug logging')
    .action(
      async (
        casesPath: string,
        options: { executor?: ExecutionProviderName; json?: boolean; verbose?: boolean },
      ) => {
        reportExitCode(
          await runBenchmarkCommand(
            benchmarkOptions(io, {
              casesPath,
              ...(options.executor === undefined ? {} : { executor: options.executor }),
              ...(options.json === undefined ? {} : { json: options.json }),
              ...(options.verbose === undefined ? {} : { verbose: options.verbose }),
            }),
          ),
        );
      },
    );

  return program;
}

/** Commander error codes that mean help or version was printed successfully. */
const INFORMATIONAL_CODES: ReadonlySet<string> = new Set([
  'commander.help',
  'commander.helpDisplayed',
  'commander.version',
]);

/**
 * Parses `argv` (without the node and script entries) and returns an exit code.
 *
 * Errors are reported as messages rather than stack traces: a failed upgrade is
 * an expected outcome, not a crash.
 */
export async function run(argv: readonly string[], io: CliIo = defaultIo): Promise<number> {
  let exitCode = EXIT_SUCCESS;
  const program = buildProgram(io, (code) => {
    exitCode = code;
  });

  if (argv.length === 0) {
    io.stdout(program.helpInformation().trimEnd());
    return EXIT_SUCCESS;
  }

  try {
    await program.parseAsync([...argv], { from: 'user' });
    return exitCode;
  } catch (error) {
    if (error instanceof CommanderError) {
      return INFORMATIONAL_CODES.has(error.code) ? EXIT_SUCCESS : EXIT_USAGE_ERROR;
    }

    io.stderr(
      isOpenUpgradeError(error)
        ? `${error.code}: ${error.message}`
        : error instanceof Error
          ? error.message
          : String(error),
    );
    return EXIT_FAILURE;
  }
}
