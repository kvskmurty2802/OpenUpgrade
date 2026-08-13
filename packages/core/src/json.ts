import { readFile } from 'node:fs/promises';
import { OpenUpgradeError } from './errors.js';

/** Reads and parses a JSON file, failing with a coded error. */
export async function readJsonFile(path: string): Promise<unknown> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch (cause) {
    throw new OpenUpgradeError('FILE_READ_FAILED', `Cannot read ${path}`, { cause });
  }

  return parseJson(raw, path);
}

/** Parses JSON, failing with a coded error that names the source. */
export function parseJson(raw: string, source: string): unknown {
  try {
    return JSON.parse(raw);
  } catch (cause) {
    throw new OpenUpgradeError('JSON_PARSE_FAILED', `Cannot parse JSON from ${source}`, { cause });
  }
}

/** True when `value` is a non-null, non-array object. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * First element of an unknown value when it is an array.
 *
 * `Array.isArray` narrows `unknown` to `any[]`, which would silently spread
 * `any` through response parsing; this keeps the element typed as `unknown`.
 */
export function firstOfArray(value: unknown): unknown {
  return Array.isArray(value) ? (value as readonly unknown[])[0] : undefined;
}

/** Returns `value[key]` when it is a string, otherwise undefined. */
export function readString(value: Record<string, unknown>, key: string): string | undefined {
  const candidate = value[key];
  return typeof candidate === 'string' ? candidate : undefined;
}

/** Returns `value[key]` as a string map, dropping non-string entries. */
export function readStringMap(
  value: Record<string, unknown>,
  key: string,
): Record<string, string> | undefined {
  const candidate = value[key];
  if (!isRecord(candidate)) {
    return undefined;
  }

  const entries = Object.entries(candidate).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  );

  return entries.length > 0 ? Object.fromEntries(entries) : {};
}
