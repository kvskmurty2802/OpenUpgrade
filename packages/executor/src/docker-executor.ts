import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import {
  OpenUpgradeError,
  createLogger,
  type CommandRequest,
  type CommandResult,
  type ExecutionProvider,
  type Logger,
} from '@openupgrade/core';
import { spawnCommand } from '@openupgrade/core';

/** Working directory the repository is mounted at inside the container. */
export const CONTAINER_WORKDIR = '/workspace';

export interface DockerExecutorOptions {
  /** Host directory mounted into the container. */
  readonly root: string;
  readonly image?: string;
  readonly network?: 'none' | 'default';
  readonly memory?: string;
  readonly timeoutMs?: number;
  readonly logger?: Logger;
  /** Docker CLI name, overridable for podman. */
  readonly dockerPath?: string;
}

/**
 * Runs project commands inside a disposable Docker container.
 *
 * One container is created per upgrade run and destroyed on dispose. The
 * repository is the only host path mounted, the container drops all Linux
 * capabilities, and no host command is ever executed on the developer machine.
 */
export class DockerExecutor implements ExecutionProvider {
  readonly name = 'docker';
  readonly #root: string;
  readonly #image: string;
  readonly #network: 'none' | 'default';
  readonly #memory: string;
  readonly #timeoutMs: number;
  readonly #logger: Logger;
  readonly #docker: string;
  readonly #containerName = `openupgrade-${randomUUID().slice(0, 12)}`;
  #started = false;
  #disposed = false;

  constructor(options: DockerExecutorOptions) {
    this.#root = resolve(options.root);
    this.#image = options.image ?? 'node:22-bookworm-slim';
    this.#network = options.network ?? 'default';
    this.#memory = options.memory ?? '2g';
    this.#timeoutMs = options.timeoutMs ?? 600_000;
    this.#logger = options.logger ?? createLogger({ level: 'silent' });
    this.#docker = options.dockerPath ?? 'docker';
  }

  /** Container name, exposed so callers can report or clean it up. */
  get containerName(): string {
    return this.#containerName;
  }

  async prepare(): Promise<void> {
    if (this.#started) {
      return;
    }

    const version = await spawnCommand({
      command: this.#docker,
      args: ['version', '--format', '{{.Server.Version}}'],
      timeoutMs: 30_000,
    });
    if (version.exitCode !== 0) {
      throw new OpenUpgradeError(
        'DOCKER_UNAVAILABLE',
        'Docker is not available. Start Docker, or select a different execution provider.',
      );
    }

    this.#logger.info(`Starting sandbox container from ${this.#image}`);
    const created = await spawnCommand({
      command: this.#docker,
      args: [
        'run',
        '--detach',
        '--name',
        this.#containerName,
        '--volume',
        `${this.#root}:${CONTAINER_WORKDIR}`,
        '--workdir',
        CONTAINER_WORKDIR,
        '--network',
        this.#network === 'none' ? 'none' : 'bridge',
        '--memory',
        this.#memory,
        // The sandbox never needs elevated privileges.
        '--cap-drop',
        'ALL',
        '--security-opt',
        'no-new-privileges',
        this.#image,
        'sleep',
        'infinity',
      ],
      timeoutMs: 120_000,
    });

    if (created.exitCode !== 0) {
      throw new OpenUpgradeError(
        'SANDBOX_START_FAILED',
        `Cannot start the sandbox container: ${created.stderr.trim() || created.stdout.trim()}`,
      );
    }

    this.#started = true;
  }

  async run(request: CommandRequest): Promise<CommandResult> {
    if (this.#disposed) {
      throw new OpenUpgradeError('SANDBOX_DISPOSED', 'The sandbox has already been destroyed');
    }
    await this.prepare();

    const workdir =
      request.cwd === undefined ? CONTAINER_WORKDIR : `${CONTAINER_WORKDIR}/${request.cwd}`;
    const envArgs = Object.entries(request.env ?? {}).flatMap(([key, value]) => [
      '--env',
      `${key}=${value}`,
    ]);

    return spawnCommand({
      command: this.#docker,
      args: [
        'exec',
        '--workdir',
        workdir,
        ...envArgs,
        this.#containerName,
        request.command,
        ...request.args,
      ],
      timeoutMs: request.timeoutMs ?? this.#timeoutMs,
      reportedCommand: request.command,
      reportedArgs: request.args,
    });
  }

  async dispose(): Promise<void> {
    if (!this.#started || this.#disposed) {
      this.#disposed = true;
      return;
    }
    this.#disposed = true;

    this.#logger.debug(`Removing sandbox container ${this.#containerName}`);
    const removed = await spawnCommand({
      command: this.#docker,
      args: ['rm', '--force', '--volumes', this.#containerName],
      timeoutMs: 60_000,
    });

    if (removed.exitCode !== 0) {
      // Leaking a container is bad but must never mask the upgrade's outcome.
      this.#logger.warn(`Could not remove container ${this.#containerName}`);
    }
  }
}
