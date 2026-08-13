import { spawn } from 'node:child_process';
import type { CommandResult } from './types/execution.js';

export interface SpawnOptions {
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly timeoutMs: number;
  /** Reported in the result instead of the real program, for docker exec wrapping. */
  readonly reportedCommand?: string;
  readonly reportedArgs?: readonly string[];
}

/** Output retained per stream, guarding against a runaway process. */
const MAX_STREAM_CHARS = 1_000_000;

/**
 * Spawns a process without a shell and collects its output.
 *
 * `shell` is never enabled: arguments reach the program exactly as given, so
 * neither model output nor package names can inject a second command.
 */
export function spawnCommand(options: SpawnOptions): Promise<CommandResult> {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const child = spawn(options.command, [...options.args], {
      shell: false,
      windowsHide: true,
      ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
      env: { ...process.env, ...options.env },
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, options.timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_STREAM_CHARS) {
        stdout += chunk.toString('utf8');
      }
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_STREAM_CHARS) {
        stderr += chunk.toString('utf8');
      }
    });

    const finish = (exitCode: number): void => {
      clearTimeout(timer);
      resolve({
        command: options.reportedCommand ?? options.command,
        args: options.reportedArgs ?? options.args,
        exitCode,
        stdout,
        stderr,
        durationMs: Date.now() - startedAt,
        timedOut,
      });
    };

    child.on('error', (error) => {
      stderr += `${error.message}\n`;
      finish(127);
    });

    child.on('close', (code) => {
      finish(code ?? (timedOut ? 124 : 1));
    });
  });
}
