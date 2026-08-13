import { resolve } from 'node:path';
import {
  createLogger,
  type CommandRequest,
  type CommandResult,
  type ExecutionProvider,
  type Logger,
} from '@openupgrade/core';
import { spawnCommand } from '@openupgrade/core';

export interface LocalExecutorOptions {
  readonly root: string;
  readonly timeoutMs?: number;
  readonly logger?: Logger;
}

/**
 * Runs project commands directly on the host.
 *
 * This provider exists for CI images that are already disposable containers and
 * for debugging. It gives the project's own scripts full access to the machine,
 * so it must never be the default and is announced loudly when selected.
 */
export class LocalExecutor implements ExecutionProvider {
  readonly name = 'local';
  readonly #root: string;
  readonly #timeoutMs: number;
  readonly #logger: Logger;

  constructor(options: LocalExecutorOptions) {
    this.#root = resolve(options.root);
    this.#timeoutMs = options.timeoutMs ?? 600_000;
    this.#logger = options.logger ?? createLogger({ level: 'silent' });
  }

  async prepare(): Promise<void> {
    this.#logger.warn(
      'Using the local executor: project commands run on this machine without isolation.',
    );
    return Promise.resolve();
  }

  async run(request: CommandRequest): Promise<CommandResult> {
    return spawnCommand({
      command: request.command,
      args: request.args,
      cwd: request.cwd === undefined ? this.#root : resolve(this.#root, request.cwd),
      timeoutMs: request.timeoutMs ?? this.#timeoutMs,
      ...(request.env === undefined ? {} : { env: request.env }),
    });
  }

  async dispose(): Promise<void> {
    return Promise.resolve();
  }
}
