/**
 * A command to execute. Programs and arguments are passed separately and never
 * concatenated into a shell string, so user or model supplied values cannot
 * inject additional commands.
 */
export interface CommandRequest {
  readonly command: string;
  readonly args: readonly string[];
  /** Working directory, relative to the execution root. Defaults to the root. */
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
}

export interface CommandResult {
  readonly command: string;
  readonly args: readonly string[];
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly durationMs: number;
  readonly timedOut: boolean;
}

/** True when the command completed with exit code 0 and was not killed. */
export function isCommandSuccessful(result: CommandResult): boolean {
  return result.exitCode === 0 && !result.timedOut;
}

/**
 * Runs project commands in a controlled environment.
 *
 * Implementations must never run commands on the host by default: the Docker
 * implementation is the supported provider, and any other implementation has to
 * be selected explicitly by the operator.
 */
export interface ExecutionProvider {
  /** Stable identifier, e.g. `docker`. Reported in pull requests. */
  readonly name: string;
  /** Creates the environment. Safe to call more than once. */
  prepare(): Promise<void>;
  run(request: CommandRequest): Promise<CommandResult>;
  /** Destroys the environment. Safe to call more than once. */
  dispose(): Promise<void>;
}
