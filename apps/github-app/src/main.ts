#!/usr/bin/env node
import { createLogger } from '@openupgrade/core';
import { loadGitHubAppConfig } from './config.js';
import { buildServer } from './server.js';

const logger = createLogger({ level: 'info', name: 'github-app' });
const config = loadGitHubAppConfig();
const server = buildServer({ config, logger });

await server.listen({ port: config.port, host: config.host });
logger.info(`Listening on ${config.host}:${String(config.port)}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void server.close().then(() => {
      process.exit(0);
    });
  });
}
