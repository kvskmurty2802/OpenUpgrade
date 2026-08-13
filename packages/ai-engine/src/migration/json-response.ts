import { OpenUpgradeError, isRecord } from '@openupgrade/core';

/**
 * Extracts a JSON object from a model reply.
 *
 * Models wrap JSON in prose or fenced blocks often enough that a bare
 * `JSON.parse` is not usable; this finds the outermost object instead.
 */
export function extractJsonObject(text: string): Record<string, unknown> {
  const fenced = /```(?:json)?\s*\n([\s\S]*?)```/u.exec(text);
  const candidate = fenced?.[1] ?? text;

  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new OpenUpgradeError('MODEL_RESPONSE_INVALID', 'The model returned no JSON object');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate.slice(start, end + 1));
  } catch (cause) {
    throw new OpenUpgradeError('MODEL_RESPONSE_INVALID', 'The model returned malformed JSON', {
      cause,
    });
  }

  if (!isRecord(parsed)) {
    throw new OpenUpgradeError('MODEL_RESPONSE_INVALID', 'The model returned a non-object');
  }
  return parsed;
}

/** Reads an array of records from a parsed model response. */
export function readObjectArray(
  value: Record<string, unknown>,
  key: string,
): readonly Record<string, unknown>[] {
  const candidate = value[key];
  return Array.isArray(candidate) ? candidate.filter(isRecord) : [];
}

/** Reads a string array, dropping non-string entries. */
export function readStringArray(value: Record<string, unknown>, key: string): readonly string[] {
  const candidate = value[key];
  return Array.isArray(candidate)
    ? candidate.filter((entry): entry is string => typeof entry === 'string')
    : [];
}
