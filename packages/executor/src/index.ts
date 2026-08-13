export const PACKAGE_ID = '@openupgrade/executor';

export { spawnCommand, type SpawnOptions } from './process.js';
export {
  CONTAINER_WORKDIR,
  DockerExecutor,
  type DockerExecutorOptions,
} from './docker-executor.js';
export { LocalExecutor, type LocalExecutorOptions } from './local-executor.js';
export { createExecutor, type ExecutorFactoryOptions } from './factory.js';
export {
  formatValidationFailure,
  resolveStepScript,
  runValidation,
  type ValidationOptions,
} from './validation/validation-engine.js';
