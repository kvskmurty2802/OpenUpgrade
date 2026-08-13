/**
 * Spread helper for optional properties.
 *
 * `exactOptionalPropertyTypes` forbids assigning `undefined` to an optional
 * field, so optional values are spread in only when they are present:
 *
 * ```ts
 * const config = { provider, ...optionalField('baseUrl', baseUrl) };
 * ```
 */
export function optionalField<K extends string, V>(
  key: K,
  value: V | undefined,
): Partial<Record<K, V>> {
  return value === undefined ? {} : ({ [key]: value } as Partial<Record<K, V>>);
}
