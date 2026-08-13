import {
  optionalField,
  type ExecutionConfig,
  type ExecutionProvider,
  type Logger,
} from '@openupgrade/core';
import { DockerExecutor } from './docker-executor.js';
import { LocalExecutor } from './local-executor.js';

export interface ExecutorFactoryOptions {
  readonly root: string;
  readonly config: ExecutionConfig;
  readonly logger?: Logger;
}

/** Builds the execution provider named in the configuration. */
export function createExecutor(options: ExecutorFactoryOptions): ExecutionProvider {
  const { root, config } = options;

  if (config.provider === 'local') {
    return new LocalExecutor({
      root,
      timeoutMs: config.timeoutMs,
      ...optionalField('logger', options.logger),
    });
  }

  return new DockerExecutor({
    root,
    image: config.image,
    network: config.network,
    memory: config.memory,
    timeoutMs: config.timeoutMs,
    ...optionalField('logger', options.logger),
  });
}
