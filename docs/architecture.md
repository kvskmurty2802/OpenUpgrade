# Architecture

## Workspace

OpenUpgrade is an npm-workspaces monorepo. `packages/*` holds libraries, `apps/*` holds deployable
entry points, and every module compiles independently through TypeScript project references
(`tsc --build`).

| Module                           | Responsibility                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------ |
| `@openupgrade/core`              | Shared types, configuration, logging, redaction, process spawning                    |
| `@openupgrade/dependency-engine` | Project analysis, npm registry client, update detection, migration source collection |
| `@openupgrade/ai-engine`         | Model providers, agent tools, agent loop, breaking-change extraction                 |
| `@openupgrade/executor`          | `ExecutionProvider`, Docker sandbox, validation engine                               |
| `@openupgrade/git-engine`        | Upgrade branches, commits, diff summaries                                            |
| `@openupgrade/github-engine`     | GitHub REST client, pull request rendering                                           |
| `@openupgrade/orchestrator`      | The end-to-end upgrade workflow                                                      |
| `@openupgrade/benchmark`         | Benchmark harness over fixture projects                                              |
| `@openupgrade/cli`               | `openupgrade` command line interface                                                 |
| `@openupgrade/github-app`        | Webhook service running upgrades on installed repositories                           |

Only `@openupgrade/core` may be depended on by everything. The engines do not depend on each
other; `orchestrator` is the single place that composes them, and both apps drive it.

> The plan's Phase 0 layout named six packages. `orchestrator` and `benchmark` were added because
> the composition step (Phase 6) and the benchmark harness (Phase 11) belong to neither an engine
> nor an app.

## The upgrade workflow

`runUpgradeWorkflow` in `packages/orchestrator` is the whole product in one function:

1. Collect release notes and changelogs for the update (deterministic HTTP).
2. Extract breaking changes from that evidence (model).
3. Rewrite the dependency range in `package.json` (deterministic — never the model).
4. Install in the sandbox. A failure here ends the run.
5. Let the agent modify source code through tools.
6. Run typecheck, lint, test, build and audit.
7. On failure, repair and re-validate, at most three times.
8. Return a result. Only `succeeded` may be published.

`publishUpgrade` then creates the branch, commits, pushes and opens the pull request. It refuses
any result that is not `succeeded`.

## Boundaries

The agent never touches the host or a shell:

```
model  ->  tool  ->  executor  ->  container
```

- Tools are the only capability surface (`packages/ai-engine/src/tools`).
- Commands are an allowlisted program plus an argument vector. `shell: false`, always.
- Paths resolve through `resolveWithinRoot`; traversal is refused.
- `DockerExecutor` mounts only the repository, drops all capabilities, sets `no-new-privileges`,
  applies a memory limit and removes the container on dispose.

## Validation

`install`, `typecheck`, `lint`, `test` and `build` gate the pull request. Steps the project has no
script for are skipped, and skipping never fails a run. `audit` runs and is reported but does not
gate, because an advisory in an unrelated transitive dependency should not block a good upgrade.
Execution stops at the first gating failure, since later steps would only report noise from it.

## Model providers

`ModelProvider` normalises tool-calling chat across vendors. `OpenAiCompatibleProvider` covers
OpenAI, OpenRouter, Ollama and any compatible gateway; Anthropic and Gemini have their own message
translation. Nothing outside `packages/ai-engine/src/providers` knows a vendor's wire format.

## Toolchain

- TypeScript strict mode, ESM (`NodeNext`), no `any`
- ESLint with type-aware `strictTypeChecked` rules; Prettier for formatting
- Vitest, all tests under `tests/`, no network and no containers
- GitHub Actions runs format, lint, build, typecheck and tests on Node 20 and 22

Tests resolve workspace packages by name but are aliased to `src`, so the suite runs without a
build while production resolution still goes through each package's `exports` field.
