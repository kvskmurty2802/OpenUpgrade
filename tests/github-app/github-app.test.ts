import { createHmac, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  RUN_EVENT_TYPE,
  buildServer,
  createAppJwt,
  parseRunRequest,
  parseWebhookTarget,
  verifyWebhookSignature,
} from '@openupgrade/github-app';

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const config = {
  appId: '12345',
  privateKey,
  webhookSecret: 'webhook-secret',
  port: 0,
  host: '127.0.0.1',
};

function sign(body: string): string {
  return `sha256=${createHmac('sha256', config.webhookSecret).update(body).digest('hex')}`;
}

describe('verifyWebhookSignature', () => {
  it('accepts a correctly signed body', () => {
    expect(verifyWebhookSignature('{"a":1}', sign('{"a":1}'), config.webhookSecret)).toBe(true);
  });

  it('rejects a tampered body', () => {
    expect(verifyWebhookSignature('{"a":2}', sign('{"a":1}'), config.webhookSecret)).toBe(false);
  });

  it('rejects a missing signature', () => {
    expect(verifyWebhookSignature('{}', undefined, config.webhookSecret)).toBe(false);
  });

  it('rejects a signature of the wrong length', () => {
    expect(verifyWebhookSignature('{}', 'sha256=short', config.webhookSecret)).toBe(false);
  });
});

describe('createAppJwt', () => {
  it('produces a three-part RS256 token with the app as issuer', () => {
    const token = createAppJwt(config.appId, privateKey, 1_700_000_000_000);
    const [header, payload, signature] = token.split('.');

    if (header === undefined || payload === undefined || signature === undefined) {
      throw new Error('expected a three part token');
    }

    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({
      alg: 'RS256',
      typ: 'JWT',
    });

    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as {
      iss: string;
      iat: number;
      exp: number;
    };
    expect(claims.iss).toBe('12345');
    expect(claims.exp - claims.iat).toBeLessThanOrEqual(600);
  });
});

describe('parseWebhookTarget', () => {
  it('reads the repository and installation', () => {
    expect(
      parseWebhookTarget({
        repository: { full_name: 'acme/site' },
        installation: { id: 42 },
      }),
    ).toEqual({ ref: { owner: 'acme', repo: 'site' }, installationId: 42 });
  });

  it('returns nothing when the payload is incomplete', () => {
    expect(parseWebhookTarget({ repository: { full_name: 'acme/site' } })).toBeUndefined();
  });
});

describe('parseRunRequest', () => {
  it('reads the requested package and limit', () => {
    expect(parseRunRequest({ client_payload: { package: 'express', limit: 3 } })).toEqual({
      packageName: 'express',
      limit: 3,
    });
  });

  it('tolerates a missing payload', () => {
    expect(parseRunRequest({})).toEqual({});
  });
});

describe('webhook server', () => {
  it('reports health', async () => {
    const app = buildServer({ config, runUpgrades: async () => Promise.resolve([]) });
    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    await app.close();
  });

  it('rejects an unsigned webhook', async () => {
    const app = buildServer({ config, runUpgrades: async () => Promise.resolve([]) });

    const response = await app.inject({
      method: 'POST',
      url: '/webhook',
      headers: { 'content-type': 'application/json', 'x-github-event': 'repository_dispatch' },
      payload: '{}',
    });

    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it('ignores events it does not act on', async () => {
    const app = buildServer({ config, runUpgrades: async () => Promise.resolve([]) });
    const body = JSON.stringify({ action: 'opened' });

    const response = await app.inject({
      method: 'POST',
      url: '/webhook',
      headers: {
        'content-type': 'application/json',
        'x-github-event': 'pull_request',
        'x-hub-signature-256': sign(body),
      },
      payload: body,
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({ status: 'ignored' });
    await app.close();
  });

  it('accepts a signed run request', async () => {
    const app = buildServer({ config, runUpgrades: async () => Promise.resolve([]) });
    const body = JSON.stringify({
      action: RUN_EVENT_TYPE,
      repository: { full_name: 'acme/site' },
      installation: { id: 42 },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/webhook',
      headers: {
        'content-type': 'application/json',
        'x-github-event': 'repository_dispatch',
        'x-hub-signature-256': sign(body),
      },
      payload: body,
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({ status: 'accepted' });
    await app.close();
  });
});
