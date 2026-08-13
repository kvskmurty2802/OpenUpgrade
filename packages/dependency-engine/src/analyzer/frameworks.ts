import type { DeclaredDependency, DetectedFramework, FrameworkId } from '@openupgrade/core';

/** Package name to framework identity. Order defines report order. */
const FRAMEWORK_REGISTRY: readonly (readonly [string, FrameworkId, string])[] = [
  ['next', 'next', 'Next.js'],
  ['nuxt', 'vue', 'Nuxt'],
  ['@angular/core', 'angular', 'Angular'],
  ['@nestjs/core', 'nest', 'NestJS'],
  ['react', 'react', 'React'],
  ['vue', 'vue', 'Vue'],
  ['svelte', 'svelte', 'Svelte'],
  ['express', 'express', 'Express'],
  ['fastify', 'fastify', 'Fastify'],
  ['vite', 'vite', 'Vite'],
  ['webpack', 'webpack', 'webpack'],
  ['jest', 'jest', 'Jest'],
  ['vitest', 'vitest', 'Vitest'],
  ['mocha', 'mocha', 'Mocha'],
  ['eslint', 'eslint', 'ESLint'],
  ['prettier', 'prettier', 'Prettier'],
];

/**
 * Detects frameworks from declared dependencies.
 *
 * Detection is name based on purpose: it must not require installing anything,
 * so it works on a repository that has never been built.
 */
export function detectFrameworks(
  dependencies: readonly DeclaredDependency[],
): readonly DetectedFramework[] {
  const declared = new Map(dependencies.map((dependency) => [dependency.name, dependency.range]));
  const seen = new Set<FrameworkId>();
  const detected: DetectedFramework[] = [];

  for (const [packageName, id, name] of FRAMEWORK_REGISTRY) {
    const range = declared.get(packageName);
    if (range === undefined || seen.has(id)) {
      continue;
    }
    seen.add(id);
    detected.push({ id, name, range });
  }

  return detected;
}
