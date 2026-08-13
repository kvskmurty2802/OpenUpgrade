import { ConfigurationError } from '@openupgrade/core';

export interface GitHubAppConfig {
  readonly appId: string;
  /** PEM encoded RSA private key. Read from the environment, never from disk. */
  readonly privateKey: string;
  readonly webhookSecret: string;
  readonly port: number;
  readonly host: string;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') {
    throw new ConfigurationError(`${name} must be set`);
  }
  return value;
}

/**
 * Reads the service configuration from the environment.
 *
 * Credentials are only ever read from environment variables so they never end
 * up in a configuration file or a container image.
 */
export function loadGitHubAppConfig(): GitHubAppConfig {
  const port = Number.parseInt(process.env['PORT'] ?? '3000', 10);

  return {
    appId: requireEnv('GITHUB_APP_ID'),
    // Newlines survive env transport as literal "\n" in most platforms.
    privateKey: requireEnv('GITHUB_APP_PRIVATE_KEY').replace(/\\n/g, '\n'),
    webhookSecret: requireEnv('GITHUB_WEBHOOK_SECRET'),
    port: Number.isInteger(port) ? port : 3000,
    host: process.env['HOST'] ?? '0.0.0.0',
  };
}
