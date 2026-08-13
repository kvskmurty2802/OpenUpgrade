import Fastify, { type FastifyInstance } from 'fastify';
import { createLogger, isRecord, readString, type Logger } from '@openupgrade/core';
import type { RepositoryRef } from '@openupgrade/github-engine';
import { createInstallationToken, verifyWebhookSignature } from './auth.js';
import type { GitHubAppConfig } from './config.js';
import { parseRunRequest, runUpgradesForRepository } from './runner.js';

/** Dispatch event type that triggers an upgrade run. */
export const RUN_EVENT_TYPE = 'openupgrade-run';

export interface ServerOptions {
  readonly config: GitHubAppConfig;
  readonly logger?: Logger;
  /** Injected in tests to observe runs without cloning anything. */
  readonly runUpgrades?: typeof runUpgradesForRepository;
}

/** Reads `owner/repo` and the installation id from a webhook payload. */
export function parseWebhookTarget(payload: Record<string, unknown>):
  | {
      readonly ref: RepositoryRef;
      readonly installationId: number;
    }
  | undefined {
  const repository = payload['repository'];
  const installation = payload['installation'];
  if (!isRecord(repository) || !isRecord(installation)) {
    return undefined;
  }

  const fullName = readString(repository, 'full_name');
  const installationId = installation['id'];
  const [owner, repo] = (fullName ?? '').split('/');

  if (owner === undefined || repo === undefined || typeof installationId !== 'number') {
    return undefined;
  }
  return { ref: { owner, repo }, installationId };
}

/**
 * Builds the webhook service.
 *
 * Every request is signature-verified before its body is looked at, and runs
 * are started detached: GitHub times out webhooks in ten seconds, while an
 * upgrade takes minutes.
 */
export function buildServer(options: ServerOptions): FastifyInstance {
  const logger = options.logger ?? createLogger({ level: 'info' });
  const runUpgrades = options.runUpgrades ?? runUpgradesForRepository;
  const app = Fastify({ logger: false, bodyLimit: 5_000_000 });

  // The raw body is required to verify the signature over exact bytes.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => {
    done(null, { raw: typeof body === 'string' ? body : body.toString('utf8') });
  });

  app.get('/health', () => ({ status: 'ok' }));

  app.post('/webhook', async (request, reply) => {
    const container = request.body as { raw?: string } | undefined;
    const raw = container?.raw ?? '';
    const signature = request.headers['x-hub-signature-256'];

    if (
      !verifyWebhookSignature(
        raw,
        typeof signature === 'string' ? signature : undefined,
        options.config.webhookSecret,
      )
    ) {
      logger.warn('Rejected a webhook with an invalid signature');
      return reply.code(401).send({ error: 'invalid signature' });
    }

    const event = request.headers['x-github-event'];
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      return reply.code(400).send({ error: 'invalid payload' });
    }

    if (!isRecord(payload)) {
      return reply.code(400).send({ error: 'invalid payload' });
    }

    if (event !== 'repository_dispatch' || readString(payload, 'action') !== RUN_EVENT_TYPE) {
      // Every other event is acknowledged and ignored.
      return reply.code(202).send({ status: 'ignored' });
    }

    const target = parseWebhookTarget(payload);
    if (target === undefined) {
      return reply.code(400).send({ error: 'missing repository or installation' });
    }

    const request_ = parseRunRequest(payload);
    void (async () => {
      try {
        const token = await createInstallationToken({
          appId: options.config.appId,
          privateKey: options.config.privateKey,
          installationId: target.installationId,
        });
        const results = await runUpgrades({ ref: target.ref, token, logger, ...request_ });
        logger.info(
          `Finished ${target.ref.owner}/${target.ref.repo}: ${String(results.length)} upgrade(s) processed`,
        );
      } catch (error) {
        logger.error(
          `Run for ${target.ref.owner}/${target.ref.repo} failed: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      }
    })();

    return reply.code(202).send({ status: 'accepted' });
  });

  return app;
}
