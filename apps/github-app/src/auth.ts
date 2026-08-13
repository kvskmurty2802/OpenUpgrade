import { createSign, timingSafeEqual, createHmac } from 'node:crypto';
import { OpenUpgradeError, isRecord, readString } from '@openupgrade/core';

/** Lifetime of the app JWT. GitHub rejects anything above ten minutes. */
const JWT_LIFETIME_SECONDS = 540;

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Mints the RS256 JWT that authenticates the app itself.
 *
 * Signed with node's crypto rather than a JWT library: the payload is three
 * fields and adding a dependency for it would not make it safer.
 */
export function createAppJwt(appId: string, privateKey: string, now = Date.now()): string {
  const issuedAt = Math.floor(now / 1000) - 60;
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({ iat: issuedAt, exp: issuedAt + JWT_LIFETIME_SECONDS, iss: appId }),
  );

  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${payload}`);
  signer.end();

  return `${header}.${payload}.${base64Url(signer.sign(privateKey))}`;
}

/** Exchanges the app JWT for a scoped installation token. */
export async function createInstallationToken(input: {
  readonly appId: string;
  readonly privateKey: string;
  readonly installationId: number;
  readonly apiUrl?: string;
  readonly fetchImpl?: typeof fetch;
}): Promise<string> {
  const fetchImpl = input.fetchImpl ?? globalThis.fetch;
  const apiUrl = (input.apiUrl ?? 'https://api.github.com').replace(/\/$/, '');

  const response = await fetchImpl(
    `${apiUrl}/app/installations/${String(input.installationId)}/access_tokens`,
    {
      method: 'POST',
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${createAppJwt(input.appId, input.privateKey)}`,
        'user-agent': 'openupgrade',
      },
    },
  );

  if (!response.ok) {
    throw new OpenUpgradeError(
      'INSTALLATION_TOKEN_FAILED',
      `GitHub refused an installation token (${String(response.status)})`,
    );
  }

  const payload: unknown = await response.json();
  const token = isRecord(payload) ? readString(payload, 'token') : undefined;
  if (token === undefined) {
    throw new OpenUpgradeError('INSTALLATION_TOKEN_FAILED', 'GitHub returned no token');
  }
  return token;
}

/**
 * Verifies the `x-hub-signature-256` header.
 *
 * Compared in constant time, and length-checked first because
 * `timingSafeEqual` throws on a length mismatch.
 */
export function verifyWebhookSignature(
  body: string,
  signature: string | undefined,
  secret: string,
): boolean {
  if (signature === undefined) {
    return false;
  }

  const expected = `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
  const provided = Buffer.from(signature);
  const computed = Buffer.from(expected);

  return provided.length === computed.length && timingSafeEqual(provided, computed);
}
