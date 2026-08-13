import { OpenUpgradeError } from '@openupgrade/core';

/** Programs the agent may run. Anything else is refused before execution. */
export const ALLOWED_COMMANDS: ReadonlySet<string> = new Set([
  'npm',
  'npx',
  'node',
  'tsc',
  'eslint',
  'prettier',
  'vitest',
  'jest',
  'mocha',
]);

/**
 * npm subcommands that publish, authenticate or otherwise reach outside the
 * sandbox. They are refused even though `npm` itself is allowed.
 */
export const DENIED_NPM_SUBCOMMANDS: ReadonlySet<string> = new Set([
  'publish',
  'unpublish',
  'login',
  'logout',
  'adduser',
  'token',
  'access',
  'owner',
  'deprecate',
  'star',
  'team',
  'profile',
  'hook',
]);

/** Argument shapes that would break out of the argv boundary. */
const SHELL_METACHARACTERS = /[;&|`$><\n\r]/;

/**
 * Validates a command before it reaches an executor.
 *
 * Commands are always spawned as a program plus an argument vector, never as a
 * shell string, so this check is defence in depth rather than the only barrier.
 */
export function assertCommandAllowed(command: string, args: readonly string[]): void {
  if (!ALLOWED_COMMANDS.has(command)) {
    throw new OpenUpgradeError(
      'COMMAND_NOT_ALLOWED',
      `Command "${command}" is not allowed. Allowed commands: ${[...ALLOWED_COMMANDS].join(', ')}`,
    );
  }

  for (const arg of args) {
    if (SHELL_METACHARACTERS.test(arg)) {
      throw new OpenUpgradeError(
        'COMMAND_NOT_ALLOWED',
        `Argument "${arg}" contains shell metacharacters`,
      );
    }
  }

  if (command === 'npm' || command === 'npx') {
    // `npm run publish` runs a project script and is fine; a bare `npm publish`
    // is not. Anywhere else in the argument vector, the word is refused, since
    // option values such as `npm --registry x login` would otherwise slip past.
    const isRunScript = args[0] === 'run' || args[0] === 'run-script';
    const denied = isRunScript ? undefined : args.find((arg) => DENIED_NPM_SUBCOMMANDS.has(arg));

    if (denied !== undefined) {
      throw new OpenUpgradeError(
        'COMMAND_NOT_ALLOWED',
        `"${command} ${denied}" is not permitted during an upgrade`,
      );
    }
  }
}
