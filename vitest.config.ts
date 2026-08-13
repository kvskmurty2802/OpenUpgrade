import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Tests import workspace packages by name but resolve to `src`, so the suite
 * runs without a prior build. Production resolution still goes through each
 * package's `exports` field.
 */
const workspaceEntryPoints: Record<string, string> = {
  '@openupgrade/core': 'packages/core/src/index.ts',
  '@openupgrade/dependency-engine': 'packages/dependency-engine/src/index.ts',
  '@openupgrade/ai-engine': 'packages/ai-engine/src/index.ts',
  '@openupgrade/executor': 'packages/executor/src/index.ts',
  '@openupgrade/git-engine': 'packages/git-engine/src/index.ts',
  '@openupgrade/github-engine': 'packages/github-engine/src/index.ts',
  '@openupgrade/orchestrator': 'packages/orchestrator/src/index.ts',
  '@openupgrade/benchmark': 'packages/benchmark/src/index.ts',
  '@openupgrade/cli': 'apps/cli/src/index.ts',
  '@openupgrade/github-app': 'apps/github-app/src/index.ts',
};

const alias = Object.fromEntries(
  Object.entries(workspaceEntryPoints).map(([name, entry]) => [
    name,
    fileURLToPath(new URL(entry, import.meta.url)),
  ]),
);

export default defineConfig({
  resolve: { alias },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reportsDirectory: 'coverage',
      include: ['packages/*/src/**/*.ts', 'apps/*/src/**/*.ts'],
    },
  },
});
