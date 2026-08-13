/**
 * The process helper lives in `@openupgrade/core` so engines that shell out to
 * host tooling (git) do not have to depend on the executor package.
 */
export { spawnCommand, type SpawnOptions } from '@openupgrade/core';
